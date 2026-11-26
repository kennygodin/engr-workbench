import { describe, expect, it } from 'bun:test';
import {
  compareTests,
  evaluateTestSchedule,
  isRegression,
  parseTestOutput,
  type TestMetrics,
} from './test-regression-policy';

const metrics = (values: Partial<TestMetrics> = {}): TestMetrics => ({
  passed: 10,
  failed: 0,
  total: 10,
  coveragePercent: 80,
  failingTests: [],
  ...values,
});

describe('parseTestOutput', () => {
  it('reads Jest/Vitest counts, ANSI colour and coverage', () => {
    const output = [
      '\x1b[31mFAIL\x1b[0m src/auth.spec.ts',
      '  \x1b[31m●\x1b[0m Auth > rejects bad tokens (12 ms)',
      'Tests:       1 failed, 11 passed, 12 total',
      'All files    |    87.5 |',
    ].join('\n');
    expect(parseTestOutput(output)).toEqual({
      passed: 11,
      failed: 1,
      total: 12,
      coveragePercent: 87.5,
      failingTests: ['Auth > rejects bad tokens'],
    });
  });

  it('reads a compact Pytest summary and no coverage', () => {
    const output = '..F....=== 7 passed, 1 failed, 8 total in 1.20s ===';
    expect(parseTestOutput(output)).toEqual({
      passed: 7,
      failed: 1,
      total: 8,
      coveragePercent: null,
      failingTests: [],
    });
  });

  it('uses the last coverage line and de-duplicates failing names', () => {
    const output = [
      'Lines        : 70.00%',
      'Coverage: 91.2%',
      'FAILED tests/a.py::test_one',
      'FAILED tests/a.py::test_one',
      '✕ renders empty state (4 ms)',
    ].join('\n');
    const result = parseTestOutput(output);
    expect(result.coveragePercent).toBe(91.2);
    expect(result.failingTests).toEqual([
      'tests/a.py::test_one',
      'renders empty state',
    ]);
  });
});

describe('compareTests', () => {
  it('reports regressions from new failures and coverage loss', () => {
    const result = compareTests(
      metrics({ failed: 1, coveragePercent: 76.5, failingTests: ['a > b'] }),
      metrics(),
    );
    expect(result.verdict).toBe('regressed');
    expect(result.coverageDelta).toBe(-3.5);
    expect(result.failedDelta).toBe(1);
    expect(result.addedFailures).toEqual(['a > b']);
    expect(isRegression(result)).toBe(true);
  });

  it('reports improvements from resolved failures and coverage gain', () => {
    const result = compareTests(
      metrics({ coveragePercent: 85 }),
      metrics({ coveragePercent: 80, failingTests: ['old check'] }),
    );
    expect(result.verdict).toBe('improved');
    expect(result.resolvedFailures).toEqual(['old check']);
    expect(isRegression(result)).toBe(false);
  });

  it('ignores small coverage noise and handles a missing baseline', () => {
    expect(
      compareTests(metrics({ coveragePercent: 80.2 }), metrics()).verdict,
    ).toBe('unchanged');
    const none = compareTests(metrics(), null);
    expect(none.verdict).toBe('unchanged');
    expect(none.coverageDelta).toBeNull();
    expect(none.summary).toContain('No baseline');
  });
});

describe('evaluateTestSchedule', () => {
  const now = new Date('2026-11-26T12:00:00Z');

  it('requires opt-in, a command and a sane interval', () => {
    expect(
      evaluateTestSchedule({
        enabled: false,
        testCommand: 'bun test',
        intervalMinutes: 60,
        lastRunAt: null,
        now,
      }).due,
    ).toBe(false);
    expect(
      evaluateTestSchedule({
        enabled: true,
        testCommand: null,
        intervalMinutes: 60,
        lastRunAt: null,
        now,
      }).due,
    ).toBe(false);
    expect(
      evaluateTestSchedule({
        enabled: true,
        testCommand: 'bun test',
        intervalMinutes: 1,
        lastRunAt: null,
        now,
      }).due,
    ).toBe(false);
  });

  it('runs immediately once, then waits for the interval; skips in-flight runs', () => {
    const input = {
      enabled: true,
      testCommand: 'bun test',
      intervalMinutes: 60,
      lastRunAt: null,
      now,
    };
    expect(evaluateTestSchedule(input).due).toBe(true);
    expect(
      evaluateTestSchedule({
        ...input,
        lastRunAt: new Date('2026-11-26T11:30:00Z'),
      }).due,
    ).toBe(false);
    expect(
      evaluateTestSchedule({
        ...input,
        lastRunAt: new Date('2026-11-26T10:00:00Z'),
        inFlight: true,
      }).due,
    ).toBe(false);
    expect(
      evaluateTestSchedule({
        ...input,
        lastRunAt: new Date('2026-11-26T10:59:00Z'),
      }).due,
    ).toBe(true);
  });
});
