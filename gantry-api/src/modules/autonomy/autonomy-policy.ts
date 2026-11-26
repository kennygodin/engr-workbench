/**
 * Pure rules for P15: turning product signals into ranked recommendations and
 * bounding an autonomous fix loop. No Nest, Prisma, shell or network here so
 * the policy can be tested without a worker or a running model.
 *
 * The loop never opens a PR itself: `evaluateAutoFixPrGate` requires the same
 * human approval stamps the ordinary change pipeline uses, and the budget
 * refuses to act on the default branch.
 */

import {
  evaluateApproval,
  type ApprovalCode,
} from '../identity/approval-policy';

export const RECOMMENDATION_SOURCES = [
  'health',
  'test',
  'security',
  'audit',
  'alert',
  'checker',
  'verify',
] as const;
export type RecommendationSource = (typeof RECOMMENDATION_SOURCES)[number];

export const RECOMMENDATION_SEVERITIES = [
  'info',
  'warning',
  'critical',
] as const;
export type RecommendationSeverity = (typeof RECOMMENDATION_SEVERITIES)[number];

/** Sources that a maker can act on directly; alerts are derived, not fixed. */
export const AUTO_FIXABLE_SOURCES: RecommendationSource[] = [
  'health',
  'test',
  'security',
  'audit',
  'checker',
  'verify',
];

const SEVERITY_SCORE: Record<string, number> = {
  info: 20,
  warning: 60,
  critical: 90,
};
const SEVERITY_RANK: Record<string, number> = {
  info: 1,
  warning: 2,
  critical: 3,
};
const MAX_FEEDBACK_CHARS = 6000;

export type FixSignal = {
  source: string;
  kind: string;
  title: string;
  detail: string;
  severity?: string;
  /** Higher is more urgent. Defaults to a score derived from severity. */
  score?: number;
  entityType?: string;
  entityId?: string;
  /** Defaults to true for sources a maker can act on. */
  autoFixable?: boolean;
};

export type FixRecommendation = {
  key: string;
  source: string;
  kind: string;
  title: string;
  detail: string;
  severity: RecommendationSeverity;
  score: number;
  autoFixable: boolean;
  entityType: string;
  entityId: string | null;
};

/** Deduplicates deterministic signals and ranks the actionable ones first. */
export function buildRecommendations(
  signals: FixSignal[],
  limit = 12,
): FixRecommendation[] {
  const unique = new Map<string, FixRecommendation>();
  for (const signal of signals) {
    const title = signal.title.trim().slice(0, 200);
    if (!title) continue;
    const severity = normalizeSeverity(signal.severity);
    const source = signal.source.trim().toLowerCase();
    const kind = signal.kind.trim().toLowerCase() || 'general';
    const entityType = signal.entityType?.trim() || 'repo';
    const entityId = signal.entityId?.trim() || null;
    const key = `${source}:${kind}:${entityType}:${entityId ?? ''}`;
    const recommendation: FixRecommendation = {
      key,
      source,
      kind,
      title,
      detail: signal.detail.trim().slice(0, 2000) || title,
      severity,
      score:
        typeof signal.score === 'number' && Number.isFinite(signal.score)
          ? Math.max(0, Math.min(100, Math.round(signal.score)))
          : SEVERITY_SCORE[severity],
      autoFixable:
        signal.autoFixable ??
        AUTO_FIXABLE_SOURCES.includes(source as RecommendationSource),
      entityType,
      entityId,
    };
    const existing = unique.get(key);
    if (!existing || recommendation.score > existing.score) {
      unique.set(key, recommendation);
    }
  }
  return [...unique.values()]
    .toSorted(
      (a, b) =>
        b.score - a.score ||
        SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
        a.key.localeCompare(b.key),
    )
    .slice(0, Math.max(0, limit));
}

/** Compact, bounded feedback for the next maker attempt. */
export function recommendationFeedback(
  recommendations: FixRecommendation[],
  limit = MAX_FEEDBACK_CHARS,
) {
  const actionable = recommendations.filter((item) => item.autoFixable);
  if (!actionable.length) return '';
  const lines = actionable.map(
    (item, index) =>
      `${index + 1}. [${item.source}/${item.severity}] ${item.title} — ${item.detail}`,
  );
  const header = 'Fix the following signals from the last run:';
  let output = header;
  for (const line of lines) {
    if (output.length + line.length + 1 > limit) break;
    output += `\n${line}`;
  }
  return output;
}

export type AutoFixBudgetInput = {
  enabled: boolean;
  attempt: number;
  maxAttempts: number;
  turns: number;
  maxTurns: number;
  costUsd: number;
  maxCostUsd: number;
  elapsedMs: number;
  maxDurationMs: number;
  branch: string;
  defaultBranch: string;
};

export type AutoFixCode =
  | 'disabled'
  | 'attempt_limit'
  | 'turn_limit'
  | 'cost_limit'
  | 'timeout'
  | 'default_branch'
  | 'no_branch';

export type AutoFixDecision = {
  allowed: boolean;
  code?: AutoFixCode;
  reason: string;
};

/** The loop stops on any cap; free models have zero cost but still face the others. */
export function evaluateAutoFixBudget(
  input: AutoFixBudgetInput,
): AutoFixDecision {
  if (!input.enabled) return deny('disabled', 'Autonomous fixes are disabled');
  const branch = safeBranch(input.branch);
  if (!branch)
    return deny(
      'no_branch',
      'Refusing to run without an isolated worktree branch',
    );
  const defaultBranch = safeBranch(input.defaultBranch);
  if (defaultBranch && branch.toLowerCase() === defaultBranch.toLowerCase()) {
    return deny(
      'default_branch',
      'Autonomous fixes never write to the default branch',
    );
  }
  if (input.maxAttempts < 1 || input.attempt >= input.maxAttempts)
    return deny('attempt_limit', 'Attempt limit reached');
  if (input.maxTurns > 0 && input.turns >= input.maxTurns)
    return deny('turn_limit', 'Turn limit reached');
  if (input.maxCostUsd > 0 && input.costUsd >= input.maxCostUsd)
    return deny('cost_limit', 'Cost limit reached');
  if (input.maxDurationMs > 0 && input.elapsedMs >= input.maxDurationMs)
    return deny('timeout', 'Time limit reached');
  return { allowed: true, reason: 'Within the autonomous fix budget' };
}

export type AutoFixPrInput = {
  requester?: string | null;
  approver: string;
  approverRole?: string | null;
  planApprovedAt?: Date | string | null;
  changeApprovedAt?: Date | string | null;
  checkerApproved?: boolean;
  verifyPassed?: boolean | null;
  branch: string;
  defaultBranch: string;
};

export type PrGateCode =
  ApprovalCode | 'missing_approval' | 'checker' | 'verify' | 'default_branch';

/**
 * Automation may prepare a fix but never opens a PR without a distinct human
 * checker/admin approving both gates. Overrides stay a human-only, logged act.
 */
export function evaluateAutoFixPrGate(input: AutoFixPrInput): {
  allowed: boolean;
  code?: PrGateCode;
  reason: string;
} {
  const branch = safeBranch(input.branch);
  const defaultBranch = safeBranch(input.defaultBranch);
  if (
    !branch ||
    (defaultBranch && branch.toLowerCase() === defaultBranch.toLowerCase())
  ) {
    return deny(
      'default_branch',
      'Autonomous fixes never open a PR from the default branch',
    );
  }
  if (!input.planApprovedAt || !input.changeApprovedAt) {
    return deny(
      'missing_approval',
      'A person must approve the plan and the change first',
    );
  }
  if (input.checkerApproved !== true) {
    return deny(
      'checker',
      'The checker must approve the diff before a PR is opened',
    );
  }
  if (input.verifyPassed === false) {
    return deny('verify', 'Verification failed; a PR cannot be opened');
  }
  // No override path: an autonomous fix cannot approve its own work.
  if (
    !evaluateApproval({
      requester: input.requester,
      approver: input.approver,
      approverRole: input.approverRole,
    }).allowed
  ) {
    return deny(
      'role_not_allowed',
      'A distinct checker or admin must approve the PR',
    );
  }
  return { allowed: true, reason: 'Human-approved fix may be opened as a PR' };
}

function safeBranch(value?: string | null) {
  return (value ?? '').trim();
}

function normalizeSeverity(value?: string | null): RecommendationSeverity {
  const severity = (value ?? 'warning').trim().toLowerCase();
  if (severity === 'critical' || severity === 'high') return 'critical';
  if (severity === 'info' || severity === 'low') return 'info';
  return 'warning';
}

function deny<T extends string>(code: T, reason: string) {
  return { allowed: false, code, reason };
}
