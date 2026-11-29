import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { ExecResult } from '../../common/utils/exec';
import { exec } from '../../common/utils/exec';
import { gantryConfig } from '../../config';
import {
  type AgentEngine,
  type AgentRole,
  type AgentRunInput,
  type EngineResult,
} from './agent-adapter';
import { parseStructured } from './structured-output';
import { openCodeErrorMessage } from './opencode-errors';

/**
 * Runs a role on the OpenCode CLI: free models, an agent harness (read/edit/
 * grep/bash) and no API key. `--auto` lets it work without a person in the loop.
 */
@Injectable()
export class OpenCodeEngine implements AgentEngine {
  readonly id = 'opencode';
  private readonly logger = new Logger(OpenCodeEngine.name);

  constructor(
    @Inject(gantryConfig.KEY)
    private readonly config: ConfigType<typeof gantryConfig>,
  ) {}

  async runOnce(
    input: AgentRunInput,
    followUp?: { sessionId: string; prompt: string },
  ): Promise<EngineResult> {
    const prompt = input.prompt;
    let sessionId: string | undefined;
    let text = '';
    let lastText = '';
    // JSON the agent wrote to files: some models "save" the answer instead of replying.
    const writtenJson: string[] = [];
    let steps = 0;
    let costUsd = 0;
    // OpenCode has no system-prompt flag, so the role's instructions lead the task.
    const task = input.instructions.trim()
      ? `${input.instructions.trim()}\n\n---\n\n${prompt}`
      : prompt;
    const fullPrompt = followUp
      ? followUp.prompt
      : input.outputSchema
        ? `${task}\n\nDo not write any files. Your final message must be only a JSON object (no prose, no markdown) that matches this schema: ${JSON.stringify(input.outputSchema)}`
        : task;

    let result: ExecResult;
    try {
      result = await exec(
        this.config.agent.opencode.bin,
        [
          'run',
          '--standalone',
          '--model',
          this.modelFor(input.role),
          '--agent',
          OPENCODE_AGENTS[input.role],
          '--format',
          'json',
          '--auto',
          ...(followUp ? ['--session', followUp.sessionId] : []),
        ],
        {
          // On stdin: one argv entry is capped at 128 KB on Linux, and a diff can pass that.
          stdin: fullPrompt,
          cwd: input.cwd,
          timeoutMs: this.config.agent.timeoutMs,
          env: { OPENCODE_CONFIG_CONTENT: OPENCODE_CONFIG },
          onLine: (line, stream) => {
            if (stream !== 'stdout') return;
            const event = parseEvent(line);
            if (!event) return;
            sessionId ??=
              typeof event.sessionID === 'string' ? event.sessionID : undefined;
            if (event.type === 'text') {
              const partText =
                typeof event.part?.text === 'string' ? event.part.text : '';
              if (partText.trim()) {
                text += `${partText}\n`;
                lastText = partText;
                input.onEvent({ type: 'text', message: partText.trim() });
              }
            } else if (event.type === 'tool_use') {
              const tool =
                typeof event.part?.tool === 'string' ? event.part.tool : '';
              const toolInput = event.part?.state?.input as
                { content?: unknown } | undefined;
              if (
                tool === 'write' &&
                typeof toolInput?.content === 'string' &&
                toolInput.content.trim().startsWith('{')
              ) {
                writtenJson.push(toolInput.content);
              }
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
      const reason = result.aborted
        ? 'Cancelled'
        : result.timedOut
          ? `Timed out after ${Math.round(this.config.agent.timeoutMs / 60000)} minutes`
          : (openCodeErrorMessage(result.stdout) ??
              (
                result.stderr.trim() ||
                result.stdout.trim() ||
                `opencode exited with code ${result.code}`
              )
                .split('\n')
                .slice(-5)
                .join('\n')) ||
            `opencode exited with code ${result.code}`;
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
      const structured = parseStructured(input.role, [
        lastText,
        text,
        ...writtenJson.reverse(),
      ]);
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
          sessionId,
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
        return this.config.agent.models.index;
      case 'plan':
        return this.config.agent.models.plan;
      case 'maker':
        return this.config.agent.models.maker;
      case 'checker':
        return this.config.agent.models.checker;
      case 'audit':
        return this.config.agent.models.audit;
    }
  }
}

/**
 * Gantry's own OpenCode agents, passed inline so no project file is needed. `--auto`
 * approves anything not explicitly denied, so the denies are what enforce the roles:
 * read-only roles cannot edit, write or run commands (the tools are removed), and the
 * maker may not commit, push or open PRs (Gantry does that after approval).
 */
const OPENCODE_CONFIG = JSON.stringify({
  agent: {
    'gantry-readonly': {
      mode: 'primary',
      description: 'Read-only: explore the code, never change it.',
      permission: {
        edit: 'deny',
        write: 'deny',
        bash: 'deny',
        webfetch: 'deny',
        task: 'deny',
      },
    },
    // Indexing is a survey, not a deep read: cap the turns so a free model can't wander.
    'gantry-indexer': {
      mode: 'primary',
      description: 'Read-only and turn-capped, for mapping a repository.',
      steps: 40,
      permission: {
        edit: 'deny',
        write: 'deny',
        bash: 'deny',
        webfetch: 'deny',
        task: 'deny',
      },
    },
    'gantry-maker': {
      mode: 'primary',
      description: 'Edits files in the worktree; Gantry owns git and PRs.',
      permission: {
        webfetch: 'deny',
        bash: {
          '*': 'allow',
          'git commit*': 'deny',
          'git push*': 'deny',
          'git checkout*': 'deny',
          'git switch*': 'deny',
          'git reset*': 'deny',
          'gh *': 'deny',
        },
      },
    },
  },
});

const OPENCODE_AGENTS: Record<AgentRole, string> = {
  index: 'gantry-indexer',
  plan: 'gantry-readonly',
  maker: 'gantry-maker',
  checker: 'gantry-readonly',
  audit: 'gantry-readonly',
};

type OpenCodeEvent = {
  type?: string;
  sessionID?: string;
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
