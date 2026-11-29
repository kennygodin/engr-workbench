/**
 * Approval policy for human approvals. Pure so it can be tested without Nest, Prisma or a
 * running database.
 *
 * Default (REQUIRE_FOUR_EYES off): the AI maker and AI checker do the work and ONE signed-in
 * person approves; whoever asked for the change may approve it, whatever their role. With
 * REQUIRE_FOUR_EYES on, the original four-eyes rules below apply (P10).
 *
 * Auth is still deliberately light: identities are names, not logins. The rule is
 * that a person may not approve their own work unless they record a reason and an
 * explicit override. That keeps the demo runnable by one person while every
 * exception is visible in the activity log.
 */

export const HUMAN_ROLES = ['maker', 'checker', 'admin'] as const;
export type HumanRole = (typeof HUMAN_ROLES)[number];

/** Deployment-wide switch, set once at boot from REQUIRE_FOUR_EYES (see `configureApprovals`). */
export const approvalSettings = { requireFourEyes: false };

export function configureApprovals(settings: { requireFourEyes: boolean }) {
  approvalSettings.requireFourEyes = settings.requireFourEyes;
}

export type ApprovalInput = {
  /** Overrides the deployment setting; mainly for tests. */
  requireFourEyes?: boolean;
  /** Name of the person who requested or produced the work. */
  requester?: string | null;
  approver: string;
  /** Stored User.role; names are used as a fallback for auth-lite identities. */
  approverRole?: string | null;
  override?: boolean;
  reason?: string;
};

export type ApprovalCode =
  'same_person' | 'role_not_allowed' | 'reason_required';

export type ApprovalDecision = {
  allowed: boolean;
  overrideApplied: boolean;
  code?: ApprovalCode;
  message?: string;
};

export function normalizeName(value?: string | null): string {
  return (value ?? '').trim().toLowerCase();
}

/** Accepts the small set of human roles used by Gantry; everything else is a maker. */
export function normalizeRole(role?: string | null): HumanRole {
  const value = normalizeName(role);
  if (value === 'checker' || value === 'reviewer') return 'checker';
  if (value === 'admin') return 'admin';
  return 'maker';
}

/** Fallback role when a caller supplies a name that is not in the users table yet. */
export function roleForActorName(name: string): HumanRole {
  return normalizeRole(name === 'admin' || name === 'checker' ? name : null);
}

export function evaluateApproval(input: ApprovalInput): ApprovalDecision {
  const requester = normalizeName(input.requester) || 'user';
  const approver = normalizeName(input.approver);
  const fourEyes = input.requireFourEyes ?? approvalSettings.requireFourEyes;
  // Single-human mode: any signed-in person can approve, including the requester.
  if (!fourEyes) {
    return approver.length > 0
      ? { allowed: true, overrideApplied: false }
      : {
          allowed: false,
          overrideApplied: false,
          code: 'role_not_allowed',
          message: 'Sign in to approve.',
        };
  }
  const role = normalizeRole(input.approverRole ?? roleForActorName(approver));
  const reason = (input.reason ?? '').trim();
  const samePerson = approver.length > 0 && approver === requester;
  const roleAllowed = role === 'checker' || role === 'admin';

  if (!samePerson && roleAllowed) {
    return { allowed: true, overrideApplied: false };
  }

  const code: ApprovalCode = samePerson ? 'same_person' : 'role_not_allowed';
  if (!input.override) {
    return {
      allowed: false,
      overrideApplied: false,
      code,
      message: samePerson
        ? 'The approver is also the requester. Use a different identity or record an override with a reason.'
        : `Role "${role}" cannot approve this action. Use a checker or admin identity, or record an override with a reason.`,
    };
  }
  if (reason.length < 3) {
    return {
      allowed: false,
      overrideApplied: false,
      code: 'reason_required',
      message: 'An override needs a reason of at least 3 characters.',
    };
  }
  return { allowed: true, overrideApplied: true };
}
