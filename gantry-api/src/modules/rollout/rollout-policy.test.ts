import { describe, expect, it } from 'bun:test';
import {
  evaluateAutoRollback,
  evaluateRollout,
  evaluateRolloutApprover,
  type AutoRollbackInput,
  type RolloutInput,
} from './rollout-policy';
import { withFourEyes } from '../identity/four-eyes.test-util';

withFourEyes();

const green: RolloutInput = {
  enabled: true,
  status: 'pr_opened',
  prUrl: 'https://github.com/acme/app/pull/1',
  mergedAt: null,
  verifyPassed: true,
  planApprovedAt: new Date('2026-11-26T10:00:00Z'),
  changeApprovedAt: new Date('2026-11-26T10:05:00Z'),
  requestedBy: 'user',
  approver: { name: 'checker', role: 'checker' },
  gateAllowed: true,
  command: 'bun run deploy',
  health: { required: true, configured: true, ok: true },
};

const failedHealth: AutoRollbackInput = {
  enabled: true,
  health: { configured: true, ok: false },
  target: {
    kind: 'deploy',
    status: 'ok',
    rolledBack: false,
    actor: 'auto',
  },
  command: 'bun run rollback',
  approver: { name: 'checker', role: 'checker' },
  gateAllowed: true,
};

describe('rollout eligibility', () => {
  it('allows a green, merged, separately approved PR behind a healthy gate', () => {
    expect(evaluateRollout(green)).toEqual({ allowed: true });
  });

  it('refuses a disabled policy', () => {
    expect(evaluateRollout({ ...green, enabled: false }).code).toBe('disabled');
  });

  it('refuses a second merge of the same run', () => {
    expect(evaluateRollout({ ...green, mergedAt: new Date() }).code).toBe(
      'already_merged',
    );
  });

  it('requires the PR to be open and linked', () => {
    expect(evaluateRollout({ ...green, status: 'making' }).code).toBe(
      'wrong_status',
    );
    expect(evaluateRollout({ ...green, prUrl: null }).code).toBe('no_pr');
  });

  it('requires a green verify and both approval stamps', () => {
    expect(evaluateRollout({ ...green, verifyPassed: false }).code).toBe(
      'not_green',
    );
    expect(evaluateRollout({ ...green, changeApprovedAt: null }).code).toBe(
      'approvals_missing',
    );
  });

  it('requires a deploy command and a checker/admin approver', () => {
    expect(evaluateRollout({ ...green, command: '  ' }).code).toBe(
      'no_command',
    );
    expect(evaluateRollout({ ...green, approver: null }).code).toBe(
      'no_approver',
    );
    expect(
      evaluateRollout({
        ...green,
        approver: { name: 'user', role: 'maker' },
      }).code,
    ).toBe('approver_invalid');
  });

  it('never lets the maker approve their own automated rollout', () => {
    expect(
      evaluateRollout({
        ...green,
        requestedBy: 'checker',
        approver: { name: 'checker', role: 'checker' },
      }).code,
    ).toBe('approver_invalid');
  });

  it('respects the security gate and the health gate', () => {
    expect(evaluateRollout({ ...green, gateAllowed: false }).code).toBe(
      'gate_blocked',
    );
    expect(
      evaluateRollout({
        ...green,
        health: { required: true, configured: false, ok: false },
      }).code,
    ).toBe('health_not_configured');
    expect(
      evaluateRollout({
        ...green,
        health: { required: true, configured: true, ok: false },
      }).code,
    ).toBe('health_failed');
    expect(
      evaluateRollout({
        ...green,
        health: { required: false, configured: false, ok: false },
      }),
    ).toEqual({ allowed: true });
  });
});

describe('rollout approver', () => {
  it('accepts checkers and admins regardless of name case', () => {
    expect(evaluateRolloutApprover({ name: ' Admin ' })).toEqual({
      allowed: true,
    });
  });

  it('rejects makers and unknown names', () => {
    expect(evaluateRolloutApprover({ name: 'maker' }).code).toBe(
      'approver_invalid',
    );
  });
});

describe('automatic rollback', () => {
  it('rolls back a healthy-policy deployment after a failed health check', () => {
    expect(evaluateAutoRollback(failedHealth)).toEqual({ allowed: true });
  });

  it('does nothing when disabled or when health is green', () => {
    expect(evaluateAutoRollback({ ...failedHealth, enabled: false }).code).toBe(
      'disabled',
    );
    expect(
      evaluateAutoRollback({
        ...failedHealth,
        health: { configured: true, ok: true },
      }).code,
    ).toBe('health_ok');
    expect(
      evaluateAutoRollback({
        ...failedHealth,
        health: { configured: false, ok: false },
      }).code,
    ).toBe('health_not_configured');
  });

  it('reuses the P10 rollback guardrails', () => {
    expect(evaluateAutoRollback({ ...failedHealth, command: '' }).code).toBe(
      'no_command',
    );
    expect(evaluateAutoRollback({ ...failedHealth, target: null }).code).toBe(
      'no_target',
    );
    expect(
      evaluateAutoRollback({
        ...failedHealth,
        target: { ...failedHealth.target, status: 'failed' },
      }).code,
    ).toBe('failed');
    expect(
      evaluateAutoRollback({
        ...failedHealth,
        target: { ...failedHealth.target, rolledBack: true },
      }).code,
    ).toBe('already_rolled_back');
  });

  it('requires a distinct checker/admin approver and an open gate', () => {
    expect(
      evaluateAutoRollback({
        ...failedHealth,
        approver: { name: 'user', role: 'maker' },
      }).code,
    ).toBe('approver_invalid');
    expect(
      evaluateAutoRollback({
        ...failedHealth,
        target: { ...failedHealth.target, actor: 'checker' },
        approver: { name: 'checker', role: 'checker' },
      }).code,
    ).toBe('approver_invalid');
    expect(
      evaluateAutoRollback({ ...failedHealth, gateAllowed: false }).code,
    ).toBe('gate_blocked');
  });
});
