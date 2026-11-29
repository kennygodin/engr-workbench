import { describe, expect, it } from 'bun:test';
import { isTransientNetworkError, retryTransient } from './retry';

describe('isTransientNetworkError', () => {
  it('matches gateway errors and network drops', () => {
    expect(
      isTransientNetworkError(
        'error checking for existing pull request: HTTP 504: 504 Gateway Timeout',
      ),
    ).toBe(true);
    expect(isTransientNetworkError('HTTP 502 Bad Gateway')).toBe(true);
    expect(
      isTransientNetworkError('fatal: Could not resolve host: github.com'),
    ).toBe(true);
  });

  it('does not match real failures', () => {
    expect(isTransientNetworkError('HTTP 422: Validation Failed')).toBe(false);
    expect(isTransientNetworkError('a pull request already exists')).toBe(
      false,
    );
    expect(isTransientNetworkError('HTTP 401: Bad credentials')).toBe(false);
  });
});

describe('retryTransient', () => {
  it('retries a transient failure and returns the later success', async () => {
    let calls = 0;
    const seen: number[] = [];
    const result = await retryTransient(
      async () => {
        calls += 1;
        if (calls < 3) throw new Error('HTTP 504: Gateway Timeout');
        return 'ok';
      },
      [1, 1, 1],
      (_message, attempt) => seen.push(attempt),
    );
    expect(result).toBe('ok');
    expect(calls).toBe(3);
    expect(seen).toEqual([1, 2]);
  });

  it('gives up after the last delay and throws the error', async () => {
    let calls = 0;
    await expect(
      retryTransient(async () => {
        calls += 1;
        throw new Error('HTTP 503 Service Unavailable');
      }, [1, 1]),
    ).rejects.toThrow('503');
    expect(calls).toBe(3);
  });

  it('does not retry a non-transient error', async () => {
    let calls = 0;
    await expect(
      retryTransient(async () => {
        calls += 1;
        throw new Error('HTTP 422: Validation Failed');
      }, [1, 1]),
    ).rejects.toThrow('422');
    expect(calls).toBe(1);
  });
});
