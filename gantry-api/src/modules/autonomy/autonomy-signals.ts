/**
 * Deterministic translation of repo signals into fix recommendations (P15).
 * Pure so it can be tested without Prisma, a worker or a model.
 */

import {
  compareTests,
  type TestMetrics,
} from '../tests/test-regression-policy';
import type { FixSignal } from './autonomy-policy';

export type SignalRepo = {
  id: string;
  defaultBranch: string;
  autoFixEnabled: boolean;
  lastHealthAt: Date | null;
  lastHealthStatus: string | null;
  lastHealthOutput: string | null;
  healthCheckUrl: string | null;
  healthCheckCommand: string | null;
};

export type SignalTestRun = {
  id: string;
  status: string;
  command: string;
  output: string | null;
  error: string | null;
  coveragePercent: number | null;
  testsPassed: number | null;
  testsFailed: number | null;
  testsTotal: number | null;
  failingTests: string[];
  createdAt: Date;
};

export type SignalBaseline = {
  coveragePercent: number | null;
  testsPassed: number | null;
  testsFailed: number | null;
  testsTotal: number | null;
  failingTests: string[];
};

export type SignalFinding = {
  id: string;
  severity: string;
  title: string;
  description: string | null;
  recommendation: string | null;
  file: string | null;
  line: number | null;
  ignored: boolean;
};

export type SignalAuditItem = {
  id: string;
  title: string;
  status: string;
  score: number;
  recommendation: string | null;
  evidence: string | null;
};

export type SignalAlert = {
  id: string;
  trigger: string;
  severity: string;
  title: string;
  summary: string;
  status: string;
  entityType: string;
  entityId: string;
};

export type SignalRun = {
  id: string;
  kind: string;
  status: string;
  error: string | null;
  checkerVerdict: unknown;
  verifyOutput: string | null;
  createdAt: Date;
};

export type SignalSnapshot = {
  repo: SignalRepo;
  latestTestRun: SignalTestRun | null;
  baseline: SignalBaseline | null;
  staticFindings: SignalFinding[];
  runtimeFindings: SignalFinding[];
  auditItems: SignalAuditItem[];
  alerts: SignalAlert[];
  failedRuns: SignalRun[];
};

const DOWN_STATUSES = new Set(['down', 'failed', 'error', 'unhealthy']);
const CRITICAL_SEVERITIES = new Set(['critical', 'high']);

/** Turns the latest snapshots into bounded, deduplicable signals. */
export function collectSignals(snapshot: SignalSnapshot): FixSignal[] {
  const signals: FixSignal[] = [];
  const { repo } = snapshot;

  if (
    repo.lastHealthStatus &&
    DOWN_STATUSES.has(repo.lastHealthStatus.toLowerCase())
  ) {
    signals.push({
      source: 'health',
      kind: 'health_down',
      title: `Health check is ${repo.lastHealthStatus}`,
      detail: tail(
        repo.lastHealthOutput ||
          'Check the configured health URL or command and restore the service.',
        1200,
      ),
      severity: 'critical',
      score: 85,
      entityType: 'repo',
      entityId: repo.id,
    });
  }

  if (snapshot.latestTestRun) {
    const run = snapshot.latestTestRun;
    if (run.status === 'failed' || run.status === 'error') {
      signals.push({
        source: 'test',
        kind: 'suite_failed',
        title: `Test suite ${run.status}`,
        detail: tail(run.error || run.output || run.command, 1200),
        severity: 'critical',
        score: 88,
        entityType: 'test_suite_run',
        entityId: run.id,
      });
    }
    const diff = compareTests(metrics(run), metrics(snapshot.baseline));
    if (diff.verdict === 'regressed') {
      signals.push({
        source: 'test',
        kind: 'regression',
        title: 'Test baseline regressed',
        detail: tail(
          `${diff.summary}${diff.addedFailures.length ? ` New failures: ${diff.addedFailures.join(', ')}` : ''}`,
          1200,
        ),
        severity: 'warning',
        score: 75,
        entityType: 'test_suite_run',
        entityId: run.id,
      });
    }
  }

  for (const finding of [
    ...snapshot.staticFindings,
    ...snapshot.runtimeFindings,
  ]) {
    if (finding.ignored) continue;
    if (!CRITICAL_SEVERITIES.has(finding.severity.toLowerCase())) continue;
    const location = finding.file
      ? `${finding.file}${finding.line ? `:${finding.line}` : ''}`
      : 'runtime response';
    signals.push({
      source: 'security',
      kind: finding.file ? 'static_finding' : 'runtime_finding',
      title: finding.title,
      detail: tail(
        finding.recommendation?.trim() ||
          finding.description?.trim() ||
          `Review ${location}.`,
        1200,
      ),
      severity: 'critical',
      score: finding.severity.toLowerCase() === 'critical' ? 92 : 78,
      entityType: 'security_finding',
      entityId: finding.id,
    });
  }

  for (const item of snapshot.auditItems) {
    if (item.recommendation?.trim() && item.status !== 'good') {
      signals.push({
        source: 'audit',
        kind: 'readiness_gap',
        title: item.title,
        detail: tail(item.recommendation, 1200),
        severity: item.score <= 30 ? 'warning' : 'info',
        score: Math.max(20, 80 - item.score),
        entityType: 'audit_item',
        entityId: item.id,
      });
    }
  }

  for (const alert of snapshot.alerts) {
    if (alert.status !== 'open') continue;
    signals.push({
      source: 'alert',
      kind: alert.trigger,
      title: alert.title,
      detail: tail(alert.summary, 1200),
      severity: alert.severity,
      score: alert.severity === 'critical' ? 95 : 50,
      autoFixable: false,
      entityType: alert.entityType,
      entityId: alert.entityId,
    });
  }

  for (const run of snapshot.failedRuns) {
    const comments = extractCheckerComments(run.checkerVerdict);
    if (comments.length) {
      signals.push({
        source: 'checker',
        kind: 'rejected',
        title: 'Checker rejected the last change',
        detail: tail(comments.join('\n'), 1200),
        severity: 'warning',
        score: 70,
        entityType: 'run',
        entityId: run.id,
      });
    }
    if (run.verifyOutput?.trim()) {
      signals.push({
        source: 'verify',
        kind: 'verify_failed',
        title: 'Verification failed on the last change',
        detail: tail(run.verifyOutput, 1200),
        severity: 'warning',
        score: 68,
        entityType: 'run',
        entityId: run.id,
      });
    }
  }

  return signals;
}

function metrics(
  row: SignalTestRun | SignalBaseline | null,
): TestMetrics | null {
  if (!row) return null;
  return {
    passed: row.testsPassed ?? 0,
    failed: row.testsFailed ?? 0,
    total: row.testsTotal ?? 0,
    coveragePercent: row.coveragePercent ?? null,
    failingTests: row.failingTests ?? [],
  };
}

function extractCheckerComments(value: unknown) {
  if (!value || typeof value !== 'object') return [];
  const verdict = value as { verdict?: unknown; comments?: unknown };
  if (verdict.verdict !== 'reject' || !Array.isArray(verdict.comments)) {
    return [];
  }
  return verdict.comments
    .map((comment) => {
      if (typeof comment === 'string') return comment;
      if (comment && typeof comment === 'object') {
        const item = comment as { body?: unknown; file?: unknown };
        if (typeof item.body === 'string') {
          return item.file ? `${item.file}: ${item.body}` : item.body;
        }
      }
      return '';
    })
    .filter(Boolean);
}

function tail(value: string, max: number) {
  const clean = value.trim();
  return clean.length > max ? clean.slice(clean.length - max) : clean;
}
