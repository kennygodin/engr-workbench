/**
 * An agent that ran out of time. Retrying it with the same prompt usually runs out again, so
 * the pipeline fails the run at once instead of spending another full timeout on it.
 */
export function isAgentTimeout(summary: string | null | undefined) {
  return /^timed out after \d+ minutes?/i.test(summary ?? '');
}
