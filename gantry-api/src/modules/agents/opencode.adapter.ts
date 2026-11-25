import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { ExecResult } from '../../common/utils/exec';
import { exec } from '../../common/utils/exec';
import { gantryConfig } from '../../config';
import {
  type AgentAdapter,
  type AgentRole,
  type AgentRunInput,
  type AgentRunResult,
} from './agent-adapter';
import { checkerSchema, indexSchema, planSchema, auditSchema } from './schemas';

/**
 * Runs a role on the OpenCode CLI: free models, an agent harness (read/edit/
 * grep/bash) and no API key. `--auto` lets it work without a person in the loop.
 */
@Injectable()
export class OpenCodeAdapter implements AgentAdapter {
  readonly id = 'opencode';
  private readonly logger = new Logger(OpenCodeAdapter.name);

  constructor(
    @Inject(gantryConfig.KEY)
    private readonly config: ConfigType<typeof gantryConfig>,
  ) {}

  async run(input: AgentRunInput): Promise<AgentRunResult> {
    let prompt = input.prompt;
    let result: AgentRunResult | undefined;
    let retry: string | undefined;
    // One retry: append the parse error and ask again for valid JSON.
    for (let attempt = 0; attempt < 2; attempt++) {
      const run = await this.runOnce(input, prompt);
      result = run.result;
      retry = run.retry;
      if (result.ok || !retry) break;
      prompt = `${input.prompt}\n\nYour previous response was not valid JSON matching the schema. ${retry}. Return only a JSON object that matches the schema.`;
    }
    return result as AgentRunResult;
  }

  private async runOnce(
    input: AgentRunInput,
    prompt: string,
  ): Promise<{ result: AgentRunResult; retry?: string }> {
    const started = Date.now();
    let text = '';
    let steps = 0;
    let costUsd = 0;
    const fullPrompt = input.outputSchema
      ? `${prompt}\n\nRespond with only a JSON object that matches this schema: ${JSON.stringify(input.outputSchema)}`
      : prompt;

    let result: ExecResult;
    try {
      result = await exec(
        this.config.opencodeBin,
        [
          'run',
          '--model',
          this.modelFor(input.role),
          '--agent',
          OPENCODE_AGENTS[input.role],
          '--format',
          'json',
          '--auto',
          fullPrompt,
        ],
        {
          cwd: input.cwd,
          timeoutMs: this.config.agentTimeoutMs,
          onLine: (line, stream) => {
            if (stream !== 'stdout') return;
            const event = parseEvent(line);
            if (!event) return;
            if (event.type === 'text') {
              const partText =
                typeof event.part?.text === 'string' ? event.part.text : '';
              if (partText.trim()) {
                text += partText;
                input.onEvent({ type: 'text', message: partText.trim() });
              }
            } else if (event.type === 'tool_use') {
              const tool =
                typeof event.part?.tool === 'string' ? event.part.tool : '';
              input.onEvent({
                type: 'tool',
                message: describeTool(
                  tool,
                  event.part?.state?.input,
                  input.cwd,
                ),
                data: { tool },
              });
            } else if (event.type === 'step_finish') {
              costUsd +=
                typeof event.part?.cost === 'number' ? event.part.cost : 0;
              steps += 1;
            }
          },
        },
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`${input.role} agent failed: ${reason}`);
      return {
        result: {
          ok: false,
          summary: reason,
          error: reason,
          costUsd: 0,
          numTurns: 0,
        },
      };
    }

    if (result.code !== 0) {
      const reason =
        Date.now() - started >= this.config.agentTimeoutMs - 5000
          ? `Timed out after ${Math.round(this.config.agentTimeoutMs / 60000)} minutes`
          : (
              result.stderr.trim() ||
              result.stdout.trim() ||
              `opencode exited with code ${result.code}`
            )
              .split('\n')
              .slice(-5)
              .join('\n') || `opencode exited with code ${result.code}`;
      this.logger.error(`${input.role} agent failed: ${reason}`);
      return {
        result: {
          ok: false,
          summary: reason,
          error: reason,
          costUsd,
          numTurns: steps,
        },
      };
    }

    const summary = text.trim() || 'Agent finished without text';
    if (input.outputSchema) {
      const structured = parseStructured(input.role, text);
      if (structured.error) {
        return {
          result: {
            ok: false,
            summary: structured.error,
            error: structured.error,
            costUsd,
            numTurns: steps,
          },
          retry: structured.error,
        };
      }
      return {
        result: {
          ok: true,
          summary,
          structured: structured.value,
          costUsd,
          numTurns: steps,
        },
      };
    }
    return { result: { ok: true, summary, costUsd, numTurns: steps } };
  }

  private modelFor(role: AgentRole): string {
    switch (role) {
      case 'index':
        return this.config.agentModelIndex;
      case 'plan':
        return this.config.agentModelPlan;
      case 'maker':
        return this.config.agentModelMaker;
      case 'checker':
        return this.config.agentModelChecker;
      case 'audit':
        return this.config.agentModelAudit;
    }
  }
}

/** OpenCode's built-in agents: the read-only roles map to its read-only agents. */
const OPENCODE_AGENTS: Record<AgentRole, string> = {
  index: 'plan',
  plan: 'plan',
  maker: 'build',
  checker: 'plan',
  audit: 'plan',
};

type OpenCodeEvent = {
  type?: string;
  part?: {
    text?: string;
    tool?: string;
    cost?: number;
    state?: { input?: unknown };
  };
};

function parseEvent(line: string): OpenCodeEvent | undefined {
  try {
    const parsed: unknown = JSON.parse(line);
    return parsed && typeof parsed === 'object'
      ? (parsed as OpenCodeEvent)
      : undefined;
  } catch {
    return undefined;
  }
}

/** Zod schema for a role, for structured output. Roles without one return raw JSON. */
function roleSchema(role: AgentRole) {
  switch (role) {
    case 'index':
      return indexSchema;
    case 'plan':
      return planSchema;
    case 'checker':
      return checkerSchema;
    case 'audit':
      return auditSchema;
    default:
      return undefined;
  }
}

/** Parse the final text: strip ```json fences, parse, validate with the role's schema. */
function parseStructured(
  role: AgentRole,
  text: string,
): { value?: unknown; error?: string } {
  const schema = roleSchema(role);
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const open = text.match(/^```[a-z]*\s*/);
  const json = (
    fenced ? fenced[1] : open ? text.slice(open[0].length) : text
  ).trim();
  if (!json) return { error: 'no_structured_output' };
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (error) {
    return {
      error: `not_valid_json: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  if (schema) {
    const parsed = schema.safeParse(value);
    if (!parsed.success) {
      return {
        error: `schema_mismatch: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`,
      };
    }
    return { value: parsed.data };
  }
  return { value };
}

/** One readable line per tool call for the live log. */
function describeTool(tool: string, rawInput: unknown, cwd: string): string {
  const input = (rawInput ?? {}) as Record<string, unknown>;
  const text = (key: string) =>
    typeof input[key] === 'string'
      ? (input[key] as string).split(`${cwd}/`).join('').split(cwd).join('.')
      : '';
  switch (tool) {
    case 'shell':
    case 'bash':
      return `$ ${text('command').slice(0, 300)}`;
    case 'read':
      return `Read ${text('filePath') || text('path')}`;
    case 'edit':
    case 'write':
      return `${tool[0].toUpperCase()}${tool.slice(1)} ${text('filePath') || text('path')}`;
    case 'glob':
      return `Glob ${text('pattern')}`;
    case 'grep':
    case 'search':
      return `Grep "${text('pattern')}"${text('path') ? ` in ${text('path')}` : ''}`;
    default:
      return tool;
  }
}
