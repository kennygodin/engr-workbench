/**
 * Pure decision for the P11 security gate. A deployment is blocked only when the
 * latest completed scan has unignored findings at or above the configured severity.
 * A missing or in-progress report does not block by default, so the demo stays usable.
 */

const SEVERITY_RANK: Record<string, number> = {
  info: 1,
  low: 2,
  medium: 3,
  high: 4,
  critical: 5,
};

export type GateFinding = { severity: string; ignored?: boolean | null };

export type GateReport = {
  /** Runtime reports (P12) are informational and never gate a deployment. */
  kind?: string | null;
  status: string;
  findings: GateFinding[];
} | null;

export type GateOptions = {
  /** Minimum severity that blocks. Defaults to critical. */
  minSeverity?: string;
  /** Block when there is no completed report. Defaults to false. */
  requireScan?: boolean;
};

export type GateDecision = {
  allowed: boolean;
  code: 'allowed' | 'no_scan' | 'scan_in_progress' | 'scan_failed' | 'findings';
  reason: string;
  blockingCount: number;
};

export function severityRank(value: string): number {
  return SEVERITY_RANK[value] ?? 0;
}

export function evaluateSecurityGate(
  report: GateReport,
  options: GateOptions = {},
): GateDecision {
  const minSeverity = options.minSeverity ?? 'critical';
  const threshold = severityRank(minSeverity);

  if (report?.kind && report.kind !== 'static') {
    return {
      allowed: true,
      code: 'allowed',
      reason: 'Runtime checks are informational and do not block deployments.',
      blockingCount: 0,
    };
  }

  if (!report) {
    return options.requireScan
      ? {
          allowed: false,
          code: 'no_scan',
          reason: 'No security scan has been run for this repo.',
          blockingCount: 0,
        }
      : {
          allowed: true,
          code: 'no_scan',
          reason: 'No security scan yet; nothing blocks the deployment.',
          blockingCount: 0,
        };
  }

  if (report.status === 'scanning' || report.status === 'pending') {
    return {
      allowed: !options.requireScan,
      code: 'scan_in_progress',
      reason: 'Security scan is still running.',
      blockingCount: 0,
    };
  }
  if (report.status !== 'completed') {
    return {
      allowed: !options.requireScan,
      code: 'scan_failed',
      reason: `Latest security scan ${report.status}.`,
      blockingCount: 0,
    };
  }

  const blocking = report.findings.filter(
    (finding) =>
      !finding.ignored && severityRank(finding.severity) >= threshold,
  );
  if (blocking.length > 0) {
    return {
      allowed: false,
      code: 'findings',
      reason: `${blocking.length} unresolved ${minSeverity} security finding(s) must be fixed or ignored before deployment.`,
      blockingCount: blocking.length,
    };
  }
  return {
    allowed: true,
    code: 'allowed',
    reason: 'No blocking security findings.',
    blockingCount: 0,
  };
}
