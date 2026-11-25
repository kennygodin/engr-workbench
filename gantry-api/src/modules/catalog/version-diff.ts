/** Minimal snapshot shape needed to compare two module versions (P8). */
export type ComparableVersion = {
  version: number;
  name: string;
  summary: string;
  health: string;
  healthNote: string | null;
  paths: string[];
  testFiles: string[];
  userStories: string[];
  acceptanceCriteria: string[];
  features: unknown;
  endpoints: unknown;
};

export type ListChange = { added: string[]; removed: string[] };
export type FieldChange = { before: string; after: string };

export type VersionDiff = {
  from: number;
  to: number;
  fields: Partial<
    Record<'name' | 'summary' | 'health' | 'healthNote', FieldChange>
  >;
  lists: {
    userStories: ListChange;
    acceptanceCriteria: ListChange;
    paths: ListChange;
    testFiles: ListChange;
    features: ListChange;
    endpoints: ListChange;
  };
  /** Total number of changed scalar fields plus added/removed list entries. */
  changeCount: number;
};

/** Turns the features/endpoints JSON snapshots into stable, readable labels. */
function jsonLabels(value: unknown, keys: string[], headCount = 1): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') return item;
      if (!item || typeof item !== 'object') return '';
      const obj = item as Record<string, unknown>;
      const parts = keys.map((key) => String(obj[key] ?? '').trim());
      const head = parts.slice(0, headCount).filter(Boolean).join(' ');
      const detail = parts.slice(headCount).filter(Boolean).join(' — ');
      return detail ? `${head || 'Unnamed'} — ${detail}` : head || 'Unnamed';
    })
    .filter(Boolean);
}

function diffList(before: string[], after: string[]): ListChange {
  const beforeSet = new Set(before);
  const afterSet = new Set(after);
  return {
    added: after.filter((item) => !beforeSet.has(item)),
    removed: before.filter((item) => !afterSet.has(item)),
  };
}

/**
 * Deterministic, read-only comparison of two indexed module versions.
 * Set semantics: duplicates are ignored and original order is preserved.
 */
export function diffVersions(
  before: ComparableVersion,
  after: ComparableVersion,
): VersionDiff {
  const fields: VersionDiff['fields'] = {};
  for (const key of ['name', 'summary', 'health', 'healthNote'] as const) {
    const from = String(before[key] ?? '');
    const to = String(after[key] ?? '');
    if (from !== to) fields[key] = { before: from, after: to };
  }

  const lists: VersionDiff['lists'] = {
    userStories: diffList(before.userStories, after.userStories),
    acceptanceCriteria: diffList(
      before.acceptanceCriteria,
      after.acceptanceCriteria,
    ),
    paths: diffList(before.paths, after.paths),
    testFiles: diffList(before.testFiles, after.testFiles),
    features: diffList(
      jsonLabels(before.features, ['name', 'description']),
      jsonLabels(after.features, ['name', 'description']),
    ),
    endpoints: diffList(
      jsonLabels(before.endpoints, ['method', 'path', 'description'], 2),
      jsonLabels(after.endpoints, ['method', 'path', 'description'], 2),
    ),
  };

  const changeCount =
    Object.keys(fields).length +
    Object.values(lists).reduce(
      (total, change) => total + change.added.length + change.removed.length,
      0,
    );

  return {
    from: before.version,
    to: after.version,
    fields,
    lists,
    changeCount,
  };
}
