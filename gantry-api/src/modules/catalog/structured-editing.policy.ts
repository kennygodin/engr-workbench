import type { RunStatus } from '../../generated/prisma/client';

/** Limits shared by the first-class story/criteria editor and the diff editor. */
export const MAX_ITEM_LENGTH = 2000;
export const MAX_DIFF_LENGTH = 120_000;

/** Normalizes one editable catalog line. Blank lines are ignored by callers. */
export function normalizeCatalogText(value: string): string | null {
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length > 0 && text.length <= MAX_ITEM_LENGTH ? text : null;
}

/**
 * Manual rows win over indexed text so a human edit survives the next re-index.
 * Order is stable: manual rows first, then indexed rows that were not edited.
 */
export function mergeCatalogTexts(
  indexed: readonly string[],
  manual: readonly string[],
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const text of [...manual, ...indexed]) {
    const normalized = normalizeCatalogText(text);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

/** Only a run waiting for a plan decision may have its plan edited in place. */
export function canEditPlan(status: RunStatus): boolean {
  return status === 'awaiting_plan_approval';
}

/** Only a run waiting for a change decision may have its review diff edited. */
export function canEditDiff(status: RunStatus): boolean {
  return status === 'awaiting_change_approval';
}

export type DiffValidation = { ok: true } | { ok: false; reason: string };

/**
 * A human-edited diff is still a unified patch, not free-form prose. The real
 * worktree is never changed here: the edit only updates what a reviewer sees
 * and is recorded in the activity log before approval.
 */
export function validateDiffPatch(patch: string): DiffValidation {
  const value = patch.trim();
  if (!value) return { ok: false, reason: 'The diff is empty' };
  if (value.length > MAX_DIFF_LENGTH)
    return {
      ok: false,
      reason: `The diff exceeds ${MAX_DIFF_LENGTH} characters`,
    };
  if (!value.includes('@@'))
    return { ok: false, reason: 'The diff must contain a unified hunk (@@)' };
  if (!value.includes('+++') || !value.includes('---'))
    return {
      ok: false,
      reason: 'The diff must contain file headers (--- / +++)',
    };
  return { ok: true };
}
