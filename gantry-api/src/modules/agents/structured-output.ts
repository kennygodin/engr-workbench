import { type AgentRole } from './agent-adapter';
import { checkerSchema, indexSchema, planSchema, auditSchema } from './schemas';

/** Zod schema for a role, for structured output. Roles without one return raw JSON. */
function roleSchema(role: AgentRole) {
  switch (role) {
    case 'index':
      return indexSchema;
    case 'plan':
      return planSchema;
    case 'checker':
      return checkerSchema;
    case 'audit':
      return auditSchema;
    default:
      return undefined;
  }
}

/**
 * Find the structured answer. Sources in order (final message, all text, JSON the
 * agent wrote to files); in each, try the whole text, fenced blocks (last first)
 * and every top-level {...} object. First one that passes the role's schema wins.
 */
export function parseStructured(
  role: AgentRole,
  sources: string[],
): { value?: unknown; error?: string } {
  const schema = roleSchema(role);
  let firstError: string | undefined;
  let sawJson = false;
  for (const source of sources) {
    for (const candidate of jsonCandidates(source)) {
      let value: unknown;
      try {
        value = parseLenient(candidate);
      } catch (error) {
        firstError ??= `not_valid_json: ${error instanceof Error ? error.message : String(error)}`;
        continue;
      }
      sawJson = true;
      if (!schema) return { value };
      const parsed = schema.safeParse(value);
      if (parsed.success) return { value: parsed.data };
      firstError = `schema_mismatch: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`;
    }
  }
  if (!sawJson && !firstError) return { error: 'no_structured_output' };
  return { error: firstError ?? 'no_structured_output' };
}

/** JSON.parse, retried with lone backslashes escaped: models write regexes like "\\d" unescaped. */
function parseLenient(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    // Keep valid escape pairs as they are; double any other backslash.
    const repaired = text.replace(/\\(["\\/bfnrtu])|\\/g, (pair, valid) =>
      valid ? pair : '\\\\',
    );
    if (repaired === text) throw error;
    return JSON.parse(repaired);
  }
}

function jsonCandidates(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const out = [trimmed];
  const fenced = [...trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map(
    (match) => match[1].trim(),
  );
  out.push(...fenced.reverse());
  out.push(...topLevelObjects(trimmed).reverse());
  return [...new Set(out)].filter(Boolean);
}

/** Balanced top-level {...} spans, skipping braces inside strings. */
function topLevelObjects(text: string): string[] {
  const spans: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"' && depth > 0) inString = true;
    else if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}' && depth > 0) {
      depth--;
      if (depth === 0) spans.push(text.slice(start, i + 1));
    }
  }
  return spans;
}
