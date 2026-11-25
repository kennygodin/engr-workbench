import { formatDistanceToNowStrict, intervalToDuration } from "date-fns";

export function timeAgo(iso: string | null | undefined) {
  if (!iso) return "never";
  return `${formatDistanceToNowStrict(new Date(iso))} ago`;
}

export function usd(value: string | number | null | undefined) {
  const amount = Number(value ?? 0);
  return `$${amount.toFixed(amount < 1 ? 3 : 2)}`;
}

export function duration(fromIso: string, toIso?: string | null) {
  const end = toIso ? new Date(toIso) : new Date();
  const parts = intervalToDuration({ start: new Date(fromIso), end });
  const h = parts.hours ?? 0;
  const m = parts.minutes ?? 0;
  const s = parts.seconds ?? 0;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

export function shortSha(sha: string | null | undefined) {
  return sha ? sha.slice(0, 7) : "—";
}

export function firstLine(text: string | null | undefined, max = 90) {
  const line = (text ?? "").split("\n")[0].trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}
