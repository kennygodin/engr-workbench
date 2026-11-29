import { describe, expect, it } from 'bun:test';
import { openCodeErrorMessage } from './opencode-errors';

describe('openCodeErrorMessage', () => {
  it('reads the error event after a step_start line', () => {
    const out = [
      '{"type":"step_start","part":{"id":"x"}}',
      '{"type":"error","error":{"type":"provider.auth","message":"No valid API key","status":401}}',
    ].join('\n');
    expect(openCodeErrorMessage(out)).toBe(
      'HTTP 401: provider.auth: No valid API key',
    );
  });

  it('uses the last error when there are several', () => {
    const out = [
      '{"type":"error","error":{"message":"first"}}',
      '{"type":"error","error":{"message":"second","status":503}}',
    ].join('\n');
    expect(openCodeErrorMessage(out)).toBe('HTTP 503: second');
  });

  it('returns null for plain text or output without an error event', () => {
    expect(openCodeErrorMessage('Segmentation fault')).toBeNull();
    expect(openCodeErrorMessage('{"type":"step_start"}')).toBeNull();
    expect(openCodeErrorMessage('')).toBeNull();
  });
});
