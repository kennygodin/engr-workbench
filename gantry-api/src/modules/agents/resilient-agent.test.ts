import { describe, expect, test } from 'bun:test';
import type { AgentEngine, AgentRunInput, EngineResult } from './agent-adapter';
import { abortContext } from '../../common/utils/exec';
import { isTransientError, ResilientAgent } from './resilient-agent';

const input = {
  role: 'plan',
  prompt: 'p',
  instructions: '',
  cwd: '.',
  onEvent: () => undefined,
} as AgentRunInput;
const ok = { ok: true, summary: 'done', costUsd: 0, numTurns: 1 };
const fail = (error: string) => ({
  ok: false,
  summary: error,
  error,
  costUsd: 0,
  numTurns: 0,
});

/** An engine that returns scripted results and records follow-ups. */
function scripted(results: EngineResult[]) {
  const followUps: unknown[] = [];
  const engine: AgentEngine = {
    id: 'fake',
    runOnce: (_input, followUp) => {
      followUps.push(followUp);
      return Promise.resolve(results.shift() as EngineResult);
    },
  };
  return { engine, followUps };
}

describe('isTransientError', () => {
  test('retries rate limits and network drops', () => {
    for (const message of [
      'Error: 429 Too Many Requests',
      'rate limit exceeded',
      'The model is overloaded',
      'HTTP 503 Service Unavailable',
      'read ECONNRESET',
      'fetch failed',
    ])
      expect(isTransientError(message)).toBe(true);
  });

  test('does not retry timeouts, bad output or empty errors', () => {
    expect(isTransientError('Timed out after 20 minutes')).toBe(false);
    expect(isTransientError('schema_mismatch: verdict is required')).toBe(
      false,
    );
    expect(isTransientError(undefined)).toBe(false);
  });
});

describe('ResilientAgent', () => {
  test('asks again in the same session when the JSON was bad', async () => {
    const { engine, followUps } = scripted([
      {
        result: fail('not_valid_json'),
        retry: 'not_valid_json',
        sessionId: 's1',
      },
      { result: ok },
    ]);
    const result = await new ResilientAgent(engine, []).run(input);
    expect(result.ok).toBe(true);
    expect(followUps[0]).toBeUndefined();
    expect(followUps[1]).toMatchObject({ sessionId: 's1' });
  });

  test('retries a rate limit, then gives up after the backoff list', async () => {
    const { engine } = scripted([
      { result: fail('429 Too Many Requests') },
      { result: ok },
    ]);
    expect((await new ResilientAgent(engine, [1]).run(input)).ok).toBe(true);
    const stuck = scripted([{ result: fail('429') }, { result: fail('429') }]);
    expect((await new ResilientAgent(stuck.engine, [1]).run(input)).ok).toBe(
      false,
    );
  });

  test('does not retry a cancelled run', async () => {
    const { engine } = scripted([{ result: fail('429') }, { result: ok }]);
    const controller = new AbortController();
    controller.abort();
    const result = await abortContext.run(controller.signal, () =>
      new ResilientAgent(engine, [1]).run(input),
    );
    expect(result.ok).toBe(false);
  });
});
