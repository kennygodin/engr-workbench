/**
 * Pure rules for first-class requirements and documents (P16).
 * Kept free of Nest/Prisma so the deterministic behaviour is unit-testable.
 */

export type GeneratedRequirement = {
  key?: string | null;
  title: string;
  body: string;
  story?: string | null;
  acceptanceCriteria?: string[];
};

export type ExistingRequirement = {
  id: string;
  key: string;
  title: string;
  body: string;
  story: string | null;
  acceptanceCriteria: string[];
  status: string;
  source: string;
  actor: string;
};

export type RequirementSeed = {
  id?: string;
  key: string;
  title: string;
  body: string;
  story: string | null;
  acceptanceCriteria: string[];
  status: string;
  source: string;
  actor: string;
};

export type GeneratedDocument = {
  kind: string;
  title: string;
  content: string;
};

const DOCUMENT_KINDS = ['requirements', 'architecture', 'user_guide', 'api'];

/** Uppercase stable key fragment; null when nothing usable was supplied. */
export function normalizeKey(input: string | null | undefined): string | null {
  const slug = (input ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || null;
}

export function formatKey(prefix: string, index: number): string {
  const safePrefix = normalizeKey(prefix) ?? 'REQ';
  return `${safePrefix}-${String(Math.max(1, index)).padStart(3, '0')}`;
}

/** Allocate unused keys deterministically, never reusing a manual requirement's key. */
export function nextKeys(
  existingKeys: string[],
  count: number,
  prefix = 'REQ',
): string[] {
  const used = new Set(existingKeys.map((key) => key.toUpperCase()));
  const keys: string[] = [];
  let index = 1;
  while (keys.length < Math.max(0, count)) {
    const candidate = formatKey(prefix, index++);
    if (used.has(candidate)) continue;
    used.add(candidate);
    keys.push(candidate);
  }
  return keys;
}

/** Link a generated story to an exact indexed story when one exists. */
export function resolveStoryLink(
  story: string | null | undefined,
  availableStories: string[],
): { story: string | null; linked: boolean } {
  const trimmed = (story ?? '').trim();
  if (!trimmed) return { story: null, linked: false };
  const exact = availableStories.find(
    (item) => item.trim().toLowerCase() === trimmed.toLowerCase(),
  );
  return { story: exact ?? trimmed, linked: Boolean(exact) };
}

/** Stories from both the module snapshot and its first-class features. */
export function collectStories(
  module: {
    userStories?: string[];
    features?: unknown;
  } | null,
): string[] {
  if (!module) return [];
  const stories = [...(module.userStories ?? [])];
  const features = Array.isArray(module.features) ? module.features : [];
  for (const feature of features) {
    if (!feature || typeof feature !== 'object') continue;
    const list = (feature as { userStories?: unknown }).userStories;
    if (!Array.isArray(list)) continue;
    for (const story of list) {
      if (typeof story === 'string') stories.push(story);
    }
  }
  return stories.filter((story) => story.trim());
}

/**
 * Upsert prepared by the generator: a matching key updates the existing row but
 * keeps its human status/actor/identity; new rows start as generated drafts.
 */
export function mergeGeneratedRequirements(
  existing: ExistingRequirement[],
  generated: GeneratedRequirement[],
  prefix = 'REQ',
): RequirementSeed[] {
  const byKey = new Map(
    existing.map((requirement) => [requirement.key.toUpperCase(), requirement]),
  );
  const allocated = new Set<string>();
  const seeds: RequirementSeed[] = [];

  for (const item of generated) {
    let key = normalizeKey(item.key);
    // A generated key matching an existing row is an update; a duplicate within
    // the same generation (or a missing key) gets a fresh, unused key.
    if (!key || allocated.has(key)) {
      key = nextKeys([...byKey.keys(), ...allocated], 1, prefix)[0];
    }
    allocated.add(key);
    const prior = byKey.get(key);
    const criteria = item.acceptanceCriteria?.length
      ? item.acceptanceCriteria
      : (prior?.acceptanceCriteria ?? []);
    seeds.push({
      id: prior?.id,
      key,
      title: (item.title || prior?.title || 'Untitled requirement').trim(),
      body: (item.body || prior?.body || '').trim(),
      story: item.story?.trim() || prior?.story || null,
      acceptanceCriteria: criteria
        .map((criterion) => criterion.trim())
        .filter(Boolean),
      status: prior?.status ?? 'draft',
      source: prior?.source ?? 'generated',
      actor: prior?.actor ?? 'system',
    });
  }
  return seeds;
}

export function documentKind(input: string | null | undefined): string {
  const kind = (input ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');
  return DOCUMENT_KINDS.includes(kind) ? kind : 'requirements';
}

/** Deterministic markdown fallback for a documentation run with no agent prose. */
export function renderRequirementsMarkdown(input: {
  repoFullName: string;
  moduleName?: string | null;
  requirements: Array<{
    key: string;
    title: string;
    body: string;
    story: string | null;
    acceptanceCriteria: string[];
  }>;
}): string {
  const scope = input.moduleName ? ` — ${input.moduleName}` : '';
  const lines = [`# Requirements — ${input.repoFullName}${scope}`, ''];
  if (input.requirements.length === 0) {
    lines.push('No requirements recorded yet.', '');
  }
  for (const requirement of input.requirements) {
    lines.push(`## ${requirement.key} — ${requirement.title}`, '');
    if (requirement.story)
      lines.push(`**User story:** ${requirement.story}`, '');
    lines.push(requirement.body || 'No detail recorded.', '');
    if (requirement.acceptanceCriteria.length > 0) {
      lines.push('**Acceptance criteria**', '');
      for (const criterion of requirement.acceptanceCriteria) {
        lines.push(`- ${criterion}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n').trim() + '\n';
}
