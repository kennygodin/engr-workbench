import { describe, expect, it } from 'bun:test';
import { evaluateSecurityGate } from './security-gate-policy';

describe('security gate policy', () => {
  it('allows a repo with no scan by default', () => {
    expect(evaluateSecurityGate(null).allowed).toBe(true);
  });

  it('can require a completed scan', () => {
    expect(evaluateSecurityGate(null, { requireScan: true }).code).toBe(
      'no_scan',
    );
    expect(
      evaluateSecurityGate(
        { status: 'scanning', findings: [] },
        {
          requireScan: true,
        },
      ).allowed,
    ).toBe(false);
  });

  it('blocks completed scans with critical findings', () => {
    const decision = evaluateSecurityGate({
      status: 'completed',
      findings: [
        { severity: 'low' },
        { severity: 'critical' },
        { severity: 'high' },
      ],
    });
    expect(decision.allowed).toBe(false);
    expect(decision.blockingCount).toBe(1);
    expect(decision.code).toBe('findings');
  });

  it('ignores dismissed findings and lower severities', () => {
    expect(
      evaluateSecurityGate({
        status: 'completed',
        findings: [
          { severity: 'critical', ignored: true },
          { severity: 'low' },
        ],
      }).allowed,
    ).toBe(true);
  });

  it('honours a custom minimum severity', () => {
    expect(
      evaluateSecurityGate(
        { status: 'completed', findings: [{ severity: 'high' }] },
        { minSeverity: 'high' },
      ).blockingCount,
    ).toBe(1);
  });

  it('does not block on a failed scan by default', () => {
    expect(
      evaluateSecurityGate({ status: 'failed', findings: [] }).allowed,
    ).toBe(true);
  });

  it('ignores runtime reports even with critical findings', () => {
    expect(
      evaluateSecurityGate({
        kind: 'runtime',
        status: 'completed',
        findings: [{ severity: 'critical' }],
      }),
    ).toEqual({
      allowed: true,
      code: 'allowed',
      reason: 'Runtime checks are informational and do not block deployments.',
      blockingCount: 0,
    });
  });
});
