/** A failed run whose change was approved and whose branch and worktree still exist. */
export function resumesAtPr(run: {
  changeApprovedAt: Date | null;
  branch: string | null;
  worktreePath: string | null;
  verifyPassed: boolean | null;
}) {
  return Boolean(
    run.changeApprovedAt &&
    run.branch &&
    run.worktreePath &&
    run.verifyPassed !== false,
  );
}
