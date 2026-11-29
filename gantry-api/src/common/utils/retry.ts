/** Gateway errors, rate limits and dropped connections from GitHub or the network. */
export function isTransientNetworkError(message: string) {
  return /\b50[0234]\b|\b429\b|gateway time-?out|bad gateway|service unavailable|rate limit|secondary rate|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|connection (?:reset|refused|timed out)|could not resolve host|timed out/i.test(
    message,
  );
}

/**
 * Runs `task`, and when it fails with a transient error waits and tries again. The delays
 * are how long to wait before each retry; any other error is thrown at once.
 */
export async function retryTransient<T>(
  task: () => Promise<T>,
  delaysMs: readonly number[] = [5_000, 15_000, 45_000],
  onRetry?: (message: string, attempt: number, delayMs: number) => void,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (attempt >= delaysMs.length || !isTransientNetworkError(message))
        throw error;
      onRetry?.(message, attempt + 1, delaysMs[attempt]);
      await new Promise((resolve) => setTimeout(resolve, delaysMs[attempt]));
    }
  }
}
