import { describe, expect, test } from 'bun:test';
import { isTransientError } from './opencode.adapter';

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
