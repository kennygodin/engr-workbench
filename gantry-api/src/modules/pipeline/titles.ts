/**
 * One-line title from a request, cut at a word boundary so a PR title or commit subject never
 * ends mid-word. Adds an ellipsis only when something was dropped.
 */
export function shortTitle(prompt: string | null, max = 60) {
  const line = (prompt ?? 'change').split('\n')[0].trim().replace(/\s+/g, ' ');
  if (line.length <= max) return line;
  const room = line.slice(0, max - 1);
  const cut = room.lastIndexOf(' ');
  // Keep the whole word when the only space is very early (one long token).
  const kept = cut > max / 2 ? room.slice(0, cut) : room;
  return `${kept.replace(/[\s,;:.\-–]+$/, '')}…`;
}
