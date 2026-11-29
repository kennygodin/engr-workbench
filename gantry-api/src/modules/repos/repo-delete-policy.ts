/** Run statuses where a worker job is running or queued. Deleting underneath it would break it. */
const JOB_STATUSES = new Set([
  'queued',
  'indexing',
  'generating',
  'planning',
  'making',
  'checking',
  'verifying',
  'opening_pr',
]);

/**
 * Why a repo can't be deleted right now, or null when it can. Runs that only wait for a
 * person (plan or change approval) don't block: they go away with the repo.
 */
export function deleteBlocker(
  runs: readonly { id: string; status: string }[],
): string | null {
  const busy = runs.filter((run) => JOB_STATUSES.has(run.status));
  if (!busy.length) return null;
  const ids = busy.map((run) => run.id.slice(0, 8)).join(', ');
  return `${busy.length} run${busy.length === 1 ? ' is' : 's are'} still working (${ids}). Cancel ${busy.length === 1 ? 'it' : 'them'} or wait, then delete the repository.`;
}
