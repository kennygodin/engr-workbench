/**
 * Pure rules for scheduled full-suite test runs and regression baselines (P14).
 * No Nest, Prisma, shell or network here: output parsing, scheduling and the
 * baseline diff must be testable without a running worker.
 */

export const TEST_RUN_STATUSES = [
  'pending',
  'running',
  'passed',
  'failed',
  'error',
] as const;
export type TestRunStatus = (typeof TEST_RUN_STATUSES)[number];

export const TEST_RUN_TRIGGERS = ['manual', 'scheduled'] as const;
export type TestRunTrigger = (typeof TEST_RUN_TRIGGERS)[number];

export type TestMetrics = {
  passed: number;
  failed: number;
  total: number;
  coveragePercent: number | null;
  failingTests: string[];
};

export type RegressionVerdict = 'improved' | 'regressed' | 'unchanged';

export type RegressionComparison = {
  coverageDelta: number | null;
  passedDelta: number;
  failedDelta: number;
  totalDelta: number;
  addedFailures: string[];
  resolvedFailures: string[];
  verdict: RegressionVerdict;
  summary: string;
};

// Built at runtime so the source has no literal control character for linters.
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const COVERAGE_TOLERANCE = 0.5;

/** Parses the common Jest/Vitest, Pytest and coverage.py summary formats. */
export function parseTestOutput(output: string): TestMetrics {
  const clean = output.replace(ANSI, '');
  const lines = clean.split(/\r?\n/);

  const jest = clean.match(
    /Tests:\s*(?:(\d+)\s+failed,\s*)?(?:(\d+)\s+passed,?\s*)?(?:(\d+)\s+total)/i,
  );
  const summary = jest
    ? {
        failed: Number(jest[1] ?? 0),
        passed: Number(jest[2] ?? 0),
        total: Number(jest[3] ?? 0),
      }
    : parseCompactSummary(lines);

  const coverage = [
    /All files\s*\|\s*([\d.]+)\s*%?/i,
    /\bLines\s*:\s*([\d.]+)\s*%/i,
    /\bCoverage\s*:\s*([\d.]+)\s*%/i,
    /\bTOTAL\s+\d+\s+\d+\s+([\d.]+)\s*%/i,
  ].map((pattern) => clean.match(pattern));
  const lastCoverage = coverage.filter(Boolean).at(-1);

  return {
    ...summary,
    coveragePercent: lastCoverage ? Number(lastCoverage[1]) : null,
    failingTests: failingTestNames(lines),
  };
}

/** "12 passed, 1 failed, 13 total" and the Pytest "=" summary line. */
function parseCompactSummary(lines: string[]) {
  const pattern =
    /(\d+)\s+passed(?:,\s*(\d+)\s+failed)?(?:,\s*(\d+)\s+skipped)?/i;
  let best = { passed: 0, failed: 0, total: 0 };
  for (const line of lines) {
    const match = line.match(pattern);
    if (!match) continue;
    const passed = Number(match[1]);
    const failed = Number(match[2] ?? 0);
    const skipped = Number(match[3] ?? 0);
    if (passed + failed + skipped > best.total) {
      best = { passed, failed, total: passed + failed + skipped };
    }
  }
  return best;
}

function failingTestNames(lines: string[]) {
  const names = new Set<string>();
  const suitePaths = new Set<string>();
  for (const line of lines) {
    const text = line.trim();
    const match = text.match(
      /^(FAIL(?:ED)?|✕|×|●)\s+(.+?)(?:\s+\(\d+(?:\.\d+)?\s*(?:ms|s)\))?$/,
    );
    if (!match) continue;
    const name = match[2]
      .replace(/^►\s*/, '')
      .replace(/\s+\[.*?\]$/, '')
      .trim();
    if (!name) continue;
    // Jest prints "FAIL src/auth.spec.ts" above the individual ● failures.
    if (
      match[1] === 'FAIL' &&
      /\.(?:tsx?|jsx?|py|go|rs|java|rb|php)$/.test(name)
    ) {
      suitePaths.add(name);
      continue;
    }
    names.add(name.slice(0, 200));
    if (names.size >= 50) break;
  }
  // Go/Pytest runs may only report the failing file, so keep it as a fallback.
  if (names.size === 0) for (const path of suitePaths) names.add(path);
  return [...names];
}

/** Compares a run with the stored baseline; a null baseline is not a regression. */
export function compareTests(
  current: TestMetrics | null,
  baseline: TestMetrics | null,
): RegressionComparison {
  const empty = {
    coverageDelta: null,
    passedDelta: 0,
    failedDelta: 0,
    totalDelta: 0,
    addedFailures: [] as string[],
    resolvedFailures: [] as string[],
  };
  if (!current || !baseline) {
    return {
      ...empty,
      verdict: 'unchanged',
      summary: 'No baseline accepted yet.',
    };
  }

  const added = current.failingTests.filter(
    (name) => !baseline.failingTests.includes(name),
  );
  const resolved = baseline.failingTests.filter(
    (name) => !current.failingTests.includes(name),
  );
  const coverageDelta =
    current.coveragePercent === null || baseline.coveragePercent === null
      ? null
      : round(current.coveragePercent - baseline.coveragePercent);
  const failedDelta = current.failed - baseline.failed;
  const result = {
    ...empty,
    coverageDelta,
    passedDelta: current.passed - baseline.passed,
    failedDelta,
    totalDelta: current.total - baseline.total,
    addedFailures: added,
    resolvedFailures: resolved,
  };

  const coverageRegressed =
    coverageDelta !== null && coverageDelta < -COVERAGE_TOLERANCE;
  const coverageImproved =
    coverageDelta !== null && coverageDelta > COVERAGE_TOLERANCE;
  const verdict: RegressionVerdict =
    failedDelta > 0 || added.length > 0 || coverageRegressed
      ? 'regressed'
      : failedDelta < 0 || resolved.length > 0 || coverageImproved
        ? 'improved'
        : 'unchanged';

  return { ...result, verdict, summary: diffSummary(result) };
}

export function isRegression(comparison: RegressionComparison) {
  return comparison.verdict === 'regressed';
}

function diffSummary(
  comparison: Omit<RegressionComparison, 'verdict' | 'summary'>,
) {
  const parts: string[] = [];
  if (comparison.coverageDelta !== null) {
    parts.push(`Coverage ${signed(comparison.coverageDelta)} pp`);
  }
  if (comparison.failedDelta !== 0) {
    parts.push(`${signed(comparison.failedDelta, true)} failing`);
  }
  if (comparison.addedFailures.length) {
    parts.push(`New: ${comparison.addedFailures.slice(0, 3).join(', ')}`);
  }
  if (comparison.resolvedFailures.length) {
    parts.push(`Fixed: ${comparison.resolvedFailures.slice(0, 3).join(', ')}`);
  }
  return parts.length ? parts.join('; ') : 'No change versus baseline.';
}

function signed(value: number, integer = false) {
  const rounded = integer ? value : round(value);
  return `${rounded >= 0 ? '+' : ''}${rounded}`;
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}

export type ScheduleInput = {
  enabled: boolean;
  testCommand: string | null;
  intervalMinutes: number;
  lastRunAt: Date | null;
  now?: Date;
  inFlight?: boolean;
};

export type ScheduleDecision = { due: boolean; reason: string };

/** Worker-only gate: opt-in repos are due once their interval has elapsed. */
export function evaluateTestSchedule(input: ScheduleInput): ScheduleDecision {
  if (!input.enabled) return { due: false, reason: 'Scheduling is disabled' };
  if (!input.testCommand?.trim())
    return { due: false, reason: 'No test command configured' };
  if (input.inFlight)
    return { due: false, reason: 'A run is already in flight' };
  const interval = input.intervalMinutes;
  if (!Number.isFinite(interval) || interval < 5)
    return { due: false, reason: 'Interval must be at least 5 minutes' };
  if (!input.lastRunAt) return { due: true, reason: 'Never run' };
  const now = input.now ?? new Date();
  const elapsed = now.getTime() - input.lastRunAt.getTime();
  if (elapsed < interval * 60_000) {
    return {
      due: false,
      reason: `Next run in ${Math.ceil((interval * 60_000 - elapsed) / 60_000)} minute(s)`,
    };
  }
  return { due: true, reason: 'Interval elapsed' };
}
