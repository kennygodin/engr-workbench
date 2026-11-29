/**
 * OpenCode prints one JSON event per line. When a model call fails the useful part is the
 * `error` event ({ type, message, status }), usually after a `step_start` line. Returns that
 * as one readable line, or null when the output has no such event.
 */
export function openCodeErrorMessage(output: string): string | null {
  const found: string[] = [];
  for (const line of output.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    try {
      const event = JSON.parse(trimmed) as {
        type?: string;
        error?: { type?: string; message?: string; status?: number };
      };
      if (event.type !== 'error' || !event.error) continue;
      const { type, message, status } = event.error;
      const parts = [
        status ? `HTTP ${status}` : null,
        type ?? null,
        message ?? null,
      ].filter(Boolean);
      if (parts.length) found.push(parts.join(': '));
    } catch {
      // not JSON; ignore
    }
  }
  return found.length ? found[found.length - 1] : null;
}
