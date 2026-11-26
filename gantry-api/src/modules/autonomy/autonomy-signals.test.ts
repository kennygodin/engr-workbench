import { describe, expect, it } from 'bun:test';
import { collectSignals, type SignalSnapshot } from './autonomy-signals';

const snapshot = (): SignalSnapshot => ({
  repo: {
    id: '11111111-1111-1111-1111-111111111111',
    defaultBranch: 'main',
    autoFixEnabled: true,
    lastHealthAt: new Date('2026-11-26T10:00:00Z'),
    lastHealthStatus: 'ok',
    lastHealthOutput: null,
    healthCheckUrl: 'http://localhost/health',
    healthCheckCommand: null,
  },
  latestTestRun: null,
  baseline: null,
  staticFindings: [],
  runtimeFindings: [],
  auditItems: [],
  alerts: [],
  failedRuns: [],
});

describe('collectSignals', () => {
  it('emits a critical health signal when the probe failed', () => {
    const failing = snapshot();
    failing.repo.lastHealthStatus = 'down';
    failing.repo.lastHealthOutput = '502 from /health';
    const result = collectSignals(failing);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      source: 'health',
      kind: 'health_down',
      severity: 'critical',
      entityId: snapshot().repo.id,
    });
  });

  it('skips health signals when the service is healthy or never probed', () => {
    expect(
      collectSignals({
        ...snapshot(),
        repo: { ...snapshot().repo, lastHealthStatus: 'ok' },
      }),
    ).toEqual([]);
    expect(
      collectSignals({
        ...snapshot(),
        repo: { ...snapshot().repo, lastHealthStatus: null },
      }),
    ).toEqual([]);
  });

  it('reports failed suites and regressions independently', () => {
    const run = {
      id: '22222222-2222-2222-2222-222222222222',
      status: 'failed',
      command: 'bun test',
      output: '1 test failed',
      error: null,
      coveragePercent: 60,
      testsPassed: 9,
      testsFailed: 1,
      testsTotal: 10,
      failingTests: ['auth.spec.ts'],
      createdAt: new Date(),
    };
    const baseline = {
      coveragePercent: 70,
      testsPassed: 10,
      testsFailed: 0,
      testsTotal: 10,
      failingTests: [],
    };
    const result = collectSignals({
      ...snapshot(),
      latestTestRun: run,
      baseline,
    });
    const kinds = result.map((signal) => signal.kind);
    expect(kinds).toContain('suite_failed');
    expect(kinds).toContain('regression');
    expect(
      result.find((signal) => signal.kind === 'regression')?.detail,
    ).toContain('auth.spec.ts');
  });

  it('ignores dismissed security findings but keeps high-severity ones', () => {
    const finding = {
      id: '33333333-3333-3333-3333-333333333333',
      severity: 'high',
      title: 'Hardcoded secret',
      description: null,
      recommendation: 'Move the secret to an environment variable',
      file: 'src/config.ts',
      line: 12,
      ignored: false,
    };
    const result = collectSignals({
      ...snapshot(),
      staticFindings: [finding, { ...finding, ignored: true }],
    });
    expect(result).toHaveLength(1);
    expect(result[0].source).toBe('security');
  });

  it('marks alerts as read-only derived signals', () => {
    const result = collectSignals({
      ...snapshot(),
      alerts: [
        {
          id: '44444444-4444-4444-4444-444444444444',
          trigger: 'test_failed',
          severity: 'critical',
          title: 'Tests failed',
          summary: 'Suite is red',
          status: 'open',
          entityType: 'test_suite_run',
          entityId: '55555555-5555-5555-5555-555555555555',
        },
      ],
    });
    expect(result[0].autoFixable).toBe(false);
  });

  it('turns checker comments and verify output into maker feedback', () => {
    const result = collectSignals({
      ...snapshot(),
      failedRuns: [
        {
          id: '66666666-6666-6666-6666-666666666666',
          kind: 'change',
          status: 'failed',
          error: null,
          checkerVerdict: {
            verdict: 'reject',
            comments: [{ body: 'Handle the null case', file: 'src/a.ts' }],
          },
          verifyOutput: 'TypeError in test',
          createdAt: new Date(),
        },
      ],
    });
    expect(result.map((signal) => signal.source)).toEqual([
      'checker',
      'verify',
    ]);
    expect(result[0].detail).toContain('src/a.ts: Handle the null case');
  });
});
