import { describe, expect, it } from 'bun:test';
import { isAgentTimeout } from './agent-timeout';

describe('isAgentTimeout', () => {
  it('matches the engines timeout message', () => {
    expect(isAgentTimeout('Timed out after 20 minutes')).toBe(true);
    expect(isAgentTimeout('Timed out after 1 minute')).toBe(true);
  });

  it('does not match other failures', () => {
    expect(isAgentTimeout('429 rate limited')).toBe(false);
    expect(isAgentTimeout('Output did not match the schema')).toBe(false);
    expect(isAgentTimeout(null)).toBe(false);
  });
});
