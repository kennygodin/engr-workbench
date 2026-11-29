import { Logger } from '@nestjs/common';
import { abortContext } from '../../common/utils/exec';
import type {
  AgentAdapter,
  AgentEngine,
  AgentRunInput,
  AgentRunResult,
} from './agent-adapter';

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
 * Wraps any engine with the behaviour every engine needs: ask again when the answer isn't
 * valid JSON (continuing the same session when the engine has one), wait and retry when
 * the model is rate-limited or the connection drops, and never retry a cancelled run.
 * The pipeline sees this, not the engine.
 */
export class ResilientAgent implements AgentAdapter {
  private readonly logger = new Logger(ResilientAgent.name);

  constructor(
    private readonly engine: AgentEngine,
    private readonly backoffMs: number[] = TRANSIENT_BACKOFF_MS,
  ) {}

  get id() {
    return this.engine.id;
  }

  async run(input: AgentRunInput): Promise<AgentRunResult> {
    let followUp: { sessionId: string; prompt: string } | undefined;
    let parseRetries = 0;
    let transientRetries = 0;
    for (;;) {
      const { result, retry, sessionId } = await this.engine.runOnce(
        input,
        followUp,
      );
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
        transientRetries < this.backoffMs.length &&
        isTransientError(result.error ?? result.summary)
      ) {
        // Free models rate-limit and drop connections: wait, then run the same task again.
        const delay = this.backoffMs[transientRetries++];
        const message = `Model unavailable (${(result.error ?? '').split('\n')[0].slice(0, 120)}). Retrying in ${Math.round(delay / 1000)}s (${transientRetries}/${this.backoffMs.length}).`;
        this.logger.warn(`${input.role}: ${message}`);
        input.onEvent({ type: 'text', message });
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      return result;
    }
  }
}
