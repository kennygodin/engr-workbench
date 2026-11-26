import { describe, expect, it } from 'bun:test';
import { evaluateRollback } from './deployment-policy';

describe('rollback guardrails', () => {
  const ok = { kind: 'deploy', status: 'ok', command: 'deploy.sh' };

  it('allows a successful, not-yet-reversed deploy with a rollback command', () => {
    expect(evaluateRollback(ok)).toEqual({ allowed: true });
  });

  it('rejects a missing rollback command', () => {
    expect(evaluateRollback({ ...ok, command: '  ' }).code).toBe('no_command');
  });

  it('rejects a missing deployment', () => {
    expect(evaluateRollback({ command: 'deploy.sh' }).code).toBe('no_target');
  });

  it('rejects rolling back a rollback', () => {
    expect(evaluateRollback({ ...ok, kind: 'rollback' }).code).toBe(
      'not_deployed',
    );
  });

  it('rejects failed deployments', () => {
    expect(evaluateRollback({ ...ok, status: 'failed' }).code).toBe('failed');
  });

  it('rejects a deployment that was already rolled back', () => {
    expect(evaluateRollback({ ...ok, rolledBack: true }).code).toBe(
      'already_rolled_back',
    );
  });
});
