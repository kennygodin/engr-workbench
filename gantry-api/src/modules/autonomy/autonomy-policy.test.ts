import { describe, expect, it } from 'bun:test';
import {
  buildRecommendations,
  evaluateAutoFixBudget,
  evaluateAutoFixPrGate,
  recommendationFeedback,
  type AutoFixBudgetInput,
  type FixSignal,
} from './autonomy-policy';
import { withFourEyes } from '../identity/four-eyes.test-util';

withFourEyes();

const budget = (
  values: Partial<AutoFixBudgetInput> = {},
): AutoFixBudgetInput => ({
  enabled: true,
  attempt: 0,
  maxAttempts: 2,
  turns: 0,
  maxTurns: 12,
  costUsd: 0,
  maxCostUsd: 2,
  elapsedMs: 0,
  maxDurationMs: 20 * 60_000,
  branch: 'gantry/fix-1',
  defaultBranch: 'main',
  ...values,
});

const signal = (values: Partial<FixSignal> = {}): FixSignal => ({
  source: 'test',
  kind: 'regression',
  title: 'Suite regressed',
  detail: 'Coverage dropped 10 pp',
  severity: 'critical',
  ...values,
});

describe('buildRecommendations', () => {
  it('ranks critical signals first and deduplicates by source/entity', () => {
    const result = buildRecommendations([
      signal({ kind: 'info', severity: 'info', score: 30 }),
      signal({ kind: 'regression', entityId: 'a' }),
      signal({ kind: 'regression', entityId: 'a', score: 95 }),
      signal({
        source: 'health',
        kind: 'down',
        severity: 'critical',
        entityId: 'b',
      }),
    ]);
    expect(result).toHaveLength(3);
    expect(result[0].score).toBe(95);
    expect(result[0].entityId).toBe('a');
    expect(result.filter((item) => item.entityId === 'a')).toHaveLength(1);
  });

  it('marks alert signals as non-auto-fixable and drops blank titles', () => {
    const result = buildRecommendations([
      signal({ source: 'alert', severity: 'critical' }),
      signal({ title: '   ' }),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].autoFixable).toBe(false);
  });

  it('clamps scores, honours explicit autoFixable and the limit', () => {
    const result = buildRecommendations(
      [
        signal({ kind: 'a', score: 500 }),
        signal({ kind: 'b', score: -10 }),
        signal({ kind: 'c', autoFixable: false }),
      ],
      3,
    );
    expect(result).toHaveLength(3);
    expect(result.map((item) => item.score)).toEqual([100, 90, 0]);
    expect(result.find((item) => item.kind === 'c')?.autoFixable).toBe(false);
  });

  it('builds bounded maker feedback from actionable recommendations only', () => {
    const feedback = recommendationFeedback([
      { ...buildRecommendations([signal()])[0], key: 'a' },
      {
        ...buildRecommendations([signal({ source: 'alert' })])[0],
        key: 'b',
      },
    ]);
    expect(feedback).toContain('Suite regressed');
    expect(feedback).not.toContain('[alert/');
  });
});

describe('evaluateAutoFixBudget', () => {
  it('allows an in-budget attempt on a worktree branch', () => {
    expect(evaluateAutoFixBudget(budget()).allowed).toBe(true);
  });

  it('refuses disabled loops, attempt/turn/cost/time overruns', () => {
    expect(evaluateAutoFixBudget(budget({ enabled: false })).code).toBe(
      'disabled',
    );
    expect(evaluateAutoFixBudget(budget({ attempt: 2 })).code).toBe(
      'attempt_limit',
    );
    expect(evaluateAutoFixBudget(budget({ turns: 12 })).code).toBe(
      'turn_limit',
    );
    expect(evaluateAutoFixBudget(budget({ costUsd: 2 })).code).toBe(
      'cost_limit',
    );
    expect(evaluateAutoFixBudget(budget({ elapsedMs: 20 * 60_000 })).code).toBe(
      'timeout',
    );
  });

  it('never runs on the default branch or without an isolated branch', () => {
    expect(evaluateAutoFixBudget(budget({ branch: 'MAIN' })).code).toBe(
      'default_branch',
    );
    expect(evaluateAutoFixBudget(budget({ branch: '' })).code).toBe(
      'no_branch',
    );
  });

  it('treats zero cost/turn caps as unlimited for free models', () => {
    expect(
      evaluateAutoFixBudget(
        budget({ maxCostUsd: 0, maxTurns: 0, costUsd: 50, turns: 50 }),
      ).allowed,
    ).toBe(true);
  });
});

describe('evaluateAutoFixPrGate', () => {
  const gate = {
    requester: 'user',
    approver: 'checker',
    approverRole: 'checker',
    planApprovedAt: '2026-11-26T10:00:00Z',
    changeApprovedAt: '2026-11-26T10:05:00Z',
    checkerApproved: true,
    verifyPassed: true,
    branch: 'gantry/fix-1',
    defaultBranch: 'main',
  };

  it('allows a PR only with both human stamps and a distinct checker', () => {
    expect(evaluateAutoFixPrGate(gate).allowed).toBe(true);
  });

  it('blocks missing approvals, unresolved checks and failed verification', () => {
    expect(
      evaluateAutoFixPrGate({ ...gate, changeApprovedAt: null }).code,
    ).toBe('missing_approval');
    expect(
      evaluateAutoFixPrGate({ ...gate, checkerApproved: false }).code,
    ).toBe('checker');
    expect(evaluateAutoFixPrGate({ ...gate, verifyPassed: false }).code).toBe(
      'verify',
    );
  });

  it('refuses self-approval, wrong roles and the default branch', () => {
    expect(
      evaluateAutoFixPrGate({
        ...gate,
        approver: 'user',
        approverRole: 'admin',
      }).code,
    ).toBe('role_not_allowed');
    expect(
      evaluateAutoFixPrGate({
        ...gate,
        approver: 'maker',
        approverRole: 'maker',
      }).code,
    ).toBe('role_not_allowed');
    expect(evaluateAutoFixPrGate({ ...gate, branch: 'main' }).code).toBe(
      'default_branch',
    );
  });
});
