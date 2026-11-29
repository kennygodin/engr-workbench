/**
 * A `gh` failure as one readable line. execOrThrow wraps the output as
 * "gh repo create ... failed (1): <what GitHub said>"; keep only what GitHub said.
 */
export function ghFailureReason(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  const said = text.replace(/^.*? failed \(\d+\):\s*/s, '').trim();
  const line = said.split('\n').find((part) => part.trim()) ?? said;
  return line.replace(/^GraphQL:\s*/i, '').slice(0, 300) || 'unknown error';
}

/** Hint for the most common mistake: an owner that isn't an account the user can create under. */
export function ghCreateHint(name: string, reason: string) {
  if (
    /does not have the correct permissions|could not resolve to an? (?:organization|user)|not found/i.test(
      reason,
    )
  ) {
    const owner = name.includes('/') ? name.split('/')[0] : null;
    return owner
      ? ` Check that "${owner}" is your GitHub username or an organisation you can create repositories in, or enter just the name to create it under your own account.`
      : '';
  }
  return '';
}
