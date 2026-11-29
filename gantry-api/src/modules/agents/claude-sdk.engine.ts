import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { query, type SDKResultMessage } from '@anthropic-ai/claude-agent-sdk';
import { gantryConfig } from '../../config';
import {
  ROLE_TOOLS,
  type AgentEngine,
  type AgentRunInput,
  type EngineResult,
} from './agent-adapter';
import { abortContext } from '../../common/utils/exec';

/** Runs a role on the Claude Agent SDK (the Claude Code harness), inside the given folder. */
@Injectable()
export class ClaudeSdkEngine implements AgentEngine {
  readonly id = 'claude-sdk';
  private readonly logger = new Logger(ClaudeSdkEngine.name);

  constructor(
    @Inject(gantryConfig.KEY)
    private readonly config: ConfigType<typeof gantryConfig>,
  ) {
    // An empty key from .env would shadow the `claude` login, so drop it.
    if (process.env.ANTHROPIC_API_KEY === '')
      delete process.env.ANTHROPIC_API_KEY;
  }

  async runOnce(input: AgentRunInput): Promise<EngineResult> {
    const tools = ROLE_TOOLS[input.role];
    const abortController = new AbortController();
    const timer = setTimeout(
      () => abortController.abort(),
      this.config.agent.timeoutMs,
    );
    // A cancelled run stops the SDK too.
    const cancel = abortContext.getStore();
    const onCancel = () => abortController.abort();
    cancel?.addEventListener('abort', onCancel, { once: true });
    if (cancel?.aborted) onCancel();
    let result: SDKResultMessage | undefined;

    try {
      const conversation = query({
        prompt: input.prompt,
        options: {
          cwd: input.cwd,
          model: this.config.agent.models.default,
          effort: input.effort ?? 'medium',
          tools,
          allowedTools: tools,
          // Anything not in allowedTools is refused instead of waiting for a person.
          permissionMode: 'dontAsk',
          // Loads the repo's CLAUDE.md so agents follow its conventions.
          settingSources: ['project'],
          systemPrompt: {
            type: 'preset',
            preset: 'claude_code',
            append: input.instructions,
          },
          maxTurns: this.config.agent.maxTurns,
          maxBudgetUsd: this.config.agent.maxBudgetUsd,
          abortController,
          ...(input.outputSchema
            ? {
                outputFormat: {
                  type: 'json_schema' as const,
                  schema: input.outputSchema,
                },
              }
            : {}),
        },
      });

      for await (const message of conversation) {
        if (message.type === 'assistant') {
          if (message.parent_tool_use_id) continue;
          for (const block of message.message.content) {
            if (block.type === 'text' && block.text.trim()) {
              input.onEvent({ type: 'text', message: block.text.trim() });
            } else if (block.type === 'tool_use') {
              input.onEvent({
                type: 'tool',
                message: describeTool(block.name, block.input, input.cwd),
                data: { tool: block.name },
              });
            }
          }
        } else if (message.type === 'result') {
          result = message;
        }
      }
    } catch (error) {
      const reason = cancel?.aborted
        ? 'Cancelled'
        : abortController.signal.aborted
          ? `Timed out after ${Math.round(this.config.agent.timeoutMs / 60000)} minutes`
          : error instanceof Error
            ? error.message
            : String(error);
      this.logger.error(`${input.role} agent failed: ${reason}`);
      return {
        result: {
          ok: false,
          summary: reason,
          error: reason,
          costUsd: result?.total_cost_usd ?? 0,
          numTurns: result?.num_turns ?? 0,
        },
      };
    } finally {
      clearTimeout(timer);
      cancel?.removeEventListener('abort', onCancel);
    }

    if (!result) {
      return {
        result: {
          ok: false,
          summary: 'Agent ended without a result',
          error: 'no_result',
          costUsd: 0,
          numTurns: 0,
        },
      };
    }
    if (result.subtype !== 'success') {
      const reason = [result.subtype, ...result.errors].join(': ');
      return {
        result: {
          ok: false,
          summary: reason,
          error: reason,
          costUsd: result.total_cost_usd,
          numTurns: result.num_turns,
        },
      };
    }
    if (input.outputSchema && result.structured_output === undefined) {
      return {
        result: {
          ok: false,
          summary: 'Agent did not return the required JSON',
          error: 'no_structured_output',
          costUsd: result.total_cost_usd,
          numTurns: result.num_turns,
        },
        retry: 'no_structured_output',
      };
    }
    return {
      result: {
        ok: !result.is_error,
        summary: result.result,
        structured: result.structured_output,
        costUsd: result.total_cost_usd,
        numTurns: result.num_turns,
      },
    };
  }
}

/** One readable line per tool call for the live log. */
function describeTool(name: string, rawInput: unknown, cwd: string): string {
  const input = (rawInput ?? {}) as Record<string, unknown>;
  const text = (key: string) =>
    typeof input[key] === 'string'
      ? (input[key] as string).split(`${cwd}/`).join('').split(cwd).join('.')
      : '';
  switch (name) {
    case 'Read':
    case 'Edit':
    case 'Write':
      return `${name} ${text('file_path')}`;
    case 'Bash':
      return `$ ${text('command').slice(0, 300)}`;
    case 'Grep':
      return `Grep "${text('pattern')}"${text('path') ? ` in ${text('path')}` : ''}`;
    case 'Glob':
      return `Glob ${text('pattern')}`;
    default:
      return name;
  }
}
