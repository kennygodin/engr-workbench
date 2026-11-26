/**
 * Pure decisions for automated rollouts (P13). Nothing here touches Nest, Prisma
 * or a shell: the service resolves identities, health and the security gate,
 * then asks these functions whether automation may proceed.
 *
 * Automation never overrides four-eyes. A rollout or an automatic rollback is
 * only allowed when a checker/admin is recorded as the approver and that person
 * is different from the requester (the run maker or the deployer).
 */

import {
  evaluateRollback,
  type RollbackDecision,
} from '../deployments/deployment-policy';
import { evaluateApproval } from '../identity/approval-policy';

export type RolloutApprover = {
  name: string;
  role?: string | null;
};

export type RolloutDecision = {
  allowed: boolean;
  code?: RolloutCode;
  message?: string;
};

export type RolloutCode =
  | 'disabled'
  | 'already_merged'
  | 'wrong_status'
  | 'no_pr'
  | 'not_green'
  | 'approvals_missing'
  | 'no_command'
  | 'no_approver'
  | 'approver_invalid'
  | 'gate_blocked'
  | 'health_not_configured'
  | 'health_failed'
  | 'health_ok'
  | NonNullable<RollbackDecision['code']>;

export type RolloutInput = {
  enabled: boolean;
  status?: string | null;
  prUrl?: string | null;
  mergedAt?: Date | string | null;
  verifyPassed?: boolean | null;
  planApprovedAt?: Date | string | null;
  changeApprovedAt?: Date | string | null;
  requestedBy?: string | null;
  approver?: RolloutApprover | null;
  gateAllowed: boolean;
  command?: string | null;
  health: { required: boolean; configured: boolean; ok: boolean };
};

export type AutoRollbackInput = {
  enabled: boolean;
  health: { configured: boolean; ok: boolean };
  target: {
    kind?: string | null;
    status?: string | null;
    rolledBack?: boolean;
    actor?: string | null;
  } | null;
  command?: string | null;
  approver?: RolloutApprover | null;
  gateAllowed: boolean;
};

function deny(code: RolloutCode, message: string): RolloutDecision {
  return { allowed: false, code, message };
}

/** The policy approver is a stored human identity, not the automation itself. */
export function evaluateRolloutApprover(
  approver?: RolloutApprover | null,
): RolloutDecision {
  if (!approver?.name?.trim()) {
    return deny(
      'no_approver',
      'Choose a checker or admin as the rollout approver.',
    );
  }
  const decision = evaluateApproval({
    requester: 'system',
    approver: approver.name,
    approverRole: approver.role,
  });
  if (!decision.allowed) {
    return deny(
      'approver_invalid',
      'Automated rollouts need a checker or admin identity as the recorded approver.',
    );
  }
  return { allowed: true };
}

function fourEyes(
  requester: string | null | undefined,
  approver: RolloutApprover,
): RolloutDecision {
  const decision = evaluateApproval({
    requester,
    approver: approver.name,
    approverRole: approver.role,
  });
  return decision.allowed
    ? { allowed: true }
    : deny('approver_invalid', decision.message ?? 'Four-eyes check failed.');
}

/** Eligibility for the first automatic deploy after a green, merged PR. */
export function evaluateRollout(input: RolloutInput): RolloutDecision {
  if (!input.enabled) {
    return deny('disabled', 'Automated rollout is not enabled for this repo.');
  }
  if (input.mergedAt) {
    return deny(
      'already_merged',
      'This run has already been recorded as merged.',
    );
  }
  if (input.status !== 'pr_opened') {
    return deny(
      'wrong_status',
      `Run is ${input.status ?? 'unknown'}, expected pr_opened.`,
    );
  }
  if (!input.prUrl) {
    return deny('no_pr', 'No pull request is linked to this run.');
  }
  if (input.verifyPassed !== true) {
    return deny(
      'not_green',
      'The verify step did not pass; the PR is not green.',
    );
  }
  if (!input.planApprovedAt || !input.changeApprovedAt) {
    return deny(
      'approvals_missing',
      'Both human approval gates must be stamped before a rollout.',
    );
  }
  if (!input.command?.trim()) {
    return deny('no_command', 'No deploy command configured for this repo.');
  }
  const approver = evaluateRolloutApprover(input.approver);
  if (!approver.allowed) return approver;
  const eyes = fourEyes(input.requestedBy, input.approver!);
  if (!eyes.allowed) return eyes;
  if (!input.gateAllowed) {
    return deny('gate_blocked', 'The security gate blocks deployment.');
  }
  if (input.health.required) {
    if (!input.health.configured) {
      return deny(
        'health_not_configured',
        'The health gate is on but no health check is configured.',
      );
    }
    if (!input.health.ok) {
      return deny('health_failed', 'Health is not green; rollout was skipped.');
    }
  }
  return { allowed: true };
}

/** Whether a failed health check may reverse its most recent successful deploy. */
export function evaluateAutoRollback(
  input: AutoRollbackInput,
): RolloutDecision {
  if (!input.enabled) {
    return deny('disabled', 'Automatic rollback is not enabled for this repo.');
  }
  if (!input.health.configured) {
    return deny(
      'health_not_configured',
      'No health check is configured, so a rollback cannot be justified.',
    );
  }
  if (input.health.ok) {
    return deny('health_ok', 'Health is green; no rollback is needed.');
  }
  const guard = evaluateRollback({
    kind: input.target?.kind,
    status: input.target?.status,
    rolledBack: input.target?.rolledBack,
    command: input.command,
  });
  if (!guard.allowed) return guard;
  const approver = evaluateRolloutApprover(input.approver);
  if (!approver.allowed) return approver;
  const eyes = fourEyes(input.target?.actor, input.approver!);
  if (!eyes.allowed) return eyes;
  if (!input.gateAllowed) {
    return deny('gate_blocked', 'The security gate blocks rollback.');
  }
  return { allowed: true };
}
