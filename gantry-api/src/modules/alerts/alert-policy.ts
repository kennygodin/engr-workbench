/**
 * Pure rules for turning a product event into an alert (P11). No Nest, Prisma or
 * network here so the behaviour can be tested in isolation.
 */

export const ALERT_TRIGGERS = [
  'run_failed',
  'verify_failed',
  'health_down',
  'critical_finding',
  'test_failed',
  'test_regression',
] as const;
export type AlertTrigger = (typeof ALERT_TRIGGERS)[number];

export const ALERT_SEVERITIES = ['info', 'warning', 'critical'] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

export const ALERT_CHANNELS = ['in_app', 'slack'] as const;
export type AlertChannel = (typeof ALERT_CHANNELS)[number];

const SEVERITY_RANK: Record<string, number> = {
  info: 1,
  warning: 2,
  critical: 3,
};

export type AlertEvent = {
  trigger: string;
  severity: string;
  repoId: string;
  entityType: string;
  entityId: string;
  title: string;
  summary: string;
  data?: Record<string, unknown>;
};

/** Fields the policy needs from a rule; the Prisma model satisfies this. */
export type AlertRuleLike = {
  enabled: boolean;
  trigger: string;
  /** "any" or a minimum severity. */
  severity: string;
  cooldownMinutes: number;
  channels: string[];
};

export type AlertDecision = {
  shouldFire: boolean;
  dedupeKey: string;
  reason?: string;
};

export function severityRank(value: string): number {
  return SEVERITY_RANK[value] ?? 0;
}

export function dedupeKeyFor(event: AlertEvent): string {
  return `${event.trigger}:${event.entityType}:${event.entityId}`;
}

/**
 * A rule fires when its trigger and minimum severity match, and the same event
 * has not already alerted inside the rule's cooldown window.
 */
export function evaluateAlert(input: {
  rule: AlertRuleLike;
  event: AlertEvent;
  lastAlertAt?: Date | null;
  now?: Date;
}): AlertDecision {
  const { rule, event } = input;
  const dedupeKey = dedupeKeyFor(event);
  if (!rule.enabled) {
    return { shouldFire: false, dedupeKey, reason: 'rule_disabled' };
  }
  if (rule.trigger !== 'any' && rule.trigger !== event.trigger) {
    return { shouldFire: false, dedupeKey, reason: 'trigger_mismatch' };
  }
  if (
    rule.severity !== 'any' &&
    severityRank(event.severity) < severityRank(rule.severity)
  ) {
    return { shouldFire: false, dedupeKey, reason: 'severity_below_threshold' };
  }
  const now = (input.now ?? new Date()).getTime();
  const last = input.lastAlertAt?.getTime();
  if (last !== undefined && Number.isFinite(last)) {
    const cooldownMs = Math.max(0, rule.cooldownMinutes) * 60_000;
    if (now - last < cooldownMs) {
      return { shouldFire: false, dedupeKey, reason: 'in_cooldown' };
    }
  }
  return { shouldFire: true, dedupeKey };
}

/** All channels a rule should actually use, with unknowns dropped. */
export function channelsFor(rule: AlertRuleLike): AlertChannel[] {
  return ALERT_CHANNELS.filter((channel) => rule.channels.includes(channel));
}
