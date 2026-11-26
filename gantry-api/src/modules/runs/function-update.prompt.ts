export interface FunctionUpdateInput {
  moduleName: string;
  symbol: string;
  file?: string;
  currentBehavior?: string;
  desiredBehavior: string;
  criteria: string[];
}

/**
 * Turns the structured "update a function" form into the free-text request the
 * existing plan → make → check pipeline already understands. Nothing here
 * executes code; the run stays in its isolated worktree behind the usual
 * human approval gates.
 */
export function buildFunctionUpdatePrompt(input: FunctionUpdateInput): string {
  const lines = [
    `Update a single function in the "${input.moduleName}" module.`,
    `Function: ${input.symbol.trim()}`,
  ];
  if (input.file?.trim()) lines.push(`File (if known): ${input.file.trim()}`);
  if (input.currentBehavior?.trim())
    lines.push(`Current behaviour: ${input.currentBehavior.trim()}`);
  lines.push(`Desired behaviour: ${input.desiredBehavior.trim()}`);

  const criteria = input.criteria
    .map((criterion) => criterion.trim())
    .filter((criterion) => criterion.length > 0);
  if (criteria.length) {
    lines.push('Acceptance criteria:');
    for (const criterion of criteria) lines.push(`- ${criterion}`);
  }

  lines.push(
    'Keep the change scoped to this function and its direct tests.',
    'Do not write to the default branch; use only the provided worktree.',
  );
  return lines.join('\n');
}
