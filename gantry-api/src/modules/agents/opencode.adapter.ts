import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { ExecResult } from '../../common/utils/exec';
import { abortContext, exec } from '../../common/utils/exec';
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
    let followUp: { sessionId: string; prompt: string } | undefined;
    let parseRetries = 0;
    let transientRetries = 0;
    for (;;) {
      const { result, retry, sessionId } = await this.runOnce(input, followUp);
      if (result.ok) return result;
      // A cancelled run must not be retried.
      if (abortContext.getStore()?.aborted) return result;
      if (retry && parseRetries < MAX_PARSE_RETRIES) {
        // The model answered but not in the schema: say what was wrong and ask again.
        parseRetries++;
        // Continue the same session: the agent keeps what it already read and only has to
        // restate the answer, instead of exploring the repo again from scratch.
        followUp = sessionId
          ? {
              sessionId,
              prompt: `Your previous response was not valid JSON matching the schema. ${retry}. Do not read or change anything else. Reply with only the JSON object that matches the schema.`,
            }
          : undefined;
        continue;
      }
      if (
        !retry &&
        transientRetries < TRANSIENT_BACKOFF_MS.length &&
        isTransientError(result.error ?? result.summary)
      ) {
        // Free models rate-limit and drop connections: wait, then run the same task again.
        const delay = TRANSIENT_BACKOFF_MS[transientRetries++];
        const message = `Model unavailable (${(result.error ?? '').split('\n')[0].slice(0, 120)}). Retrying in ${Math.round(delay / 1000)}s (${transientRetries}/${TRANSIENT_BACKOFF_MS.length}).`;
        this.logger.warn(`${input.role}: ${message}`);
        input.onEvent({ type: 'text', message });
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      return result;
    }
  }

  private async runOnce(
    input: AgentRunInput,
    followUp?: { sessionId: string; prompt: string },
  ): Promise<{ result: AgentRunResult; retry?: string; sessionId?: string }> {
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
        this.config.opencodeBin,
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
          timeoutMs: this.config.agentTimeoutMs,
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

const MAX_PARSE_RETRIES = 2;
/** Waits before each retry of a transient model failure. */
const TRANSIENT_BACKOFF_MS = [10_000, 30_000, 60_000];

/** Rate limits, overload and dropped connections: worth retrying. A timeout is not (it already cost 20 minutes). */
export function isTransientError(message: string | undefined): boolean {
  if (!message || /timed out after/i.test(message)) return false;
  return /\b429\b|rate.?limit|too many requests|overload|\b50[0234]\b|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|fetch failed|network|temporarily|unavailable|quota/i.test(
    message,
  );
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

/**
 * Find the structured answer. Sources in order (final message, all text, JSON the
 * agent wrote to files); in each, try the whole text, fenced blocks (last first)
 * and every top-level {...} object. First one that passes the role's schema wins.
 */
function parseStructured(
  role: AgentRole,
  sources: string[],
): { value?: unknown; error?: string } {
  const schema = roleSchema(role);
  let firstError: string | undefined;
  let sawJson = false;
  for (const source of sources) {
    for (const candidate of jsonCandidates(source)) {
      let value: unknown;
      try {
        value = parseLenient(candidate);
      } catch (error) {
        firstError ??= `not_valid_json: ${error instanceof Error ? error.message : String(error)}`;
        continue;
      }
      sawJson = true;
      if (!schema) return { value };
      const parsed = schema.safeParse(value);
      if (parsed.success) return { value: parsed.data };
      firstError = `schema_mismatch: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`;
    }
  }
  if (!sawJson && !firstError) return { error: 'no_structured_output' };
  return { error: firstError ?? 'no_structured_output' };
}

/** JSON.parse, retried with lone backslashes escaped: models write regexes like "\\d" unescaped. */
function parseLenient(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    // Keep valid escape pairs as they are; double any other backslash.
    const repaired = text.replace(/\\(["\\/bfnrtu])|\\/g, (pair, valid) =>
      valid ? pair : '\\\\',
    );
    if (repaired === text) throw error;
    return JSON.parse(repaired);
  }
}

function jsonCandidates(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const out = [trimmed];
  const fenced = [...trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map(
    (match) => match[1].trim(),
  );
  out.push(...fenced.reverse());
  out.push(...topLevelObjects(trimmed).reverse());
  return [...new Set(out)].filter(Boolean);
}

/** Balanced top-level {...} spans, skipping braces inside strings. */
function topLevelObjects(text: string): string[] {
  const spans: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"' && depth > 0) inString = true;
    else if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}' && depth > 0) {
      depth--;
      if (depth === 0) spans.push(text.slice(start, i + 1));
    }
  }
  return spans;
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
