import { describe, expect, it } from 'bun:test';
import {
  channelsFor,
  dedupeKeyFor,
  evaluateAlert,
  severityRank,
  type AlertEvent,
  type AlertRuleLike,
} from './alert-policy';

const rule: AlertRuleLike = {
  enabled: true,
  trigger: 'run_failed',
  severity: 'warning',
  cooldownMinutes: 30,
  channels: ['in_app', 'slack', 'unknown'],
};

const event: AlertEvent = {
  trigger: 'run_failed',
  severity: 'critical',
  repoId: 'repo-1',
  entityType: 'run',
  entityId: 'run-1',
  title: 'Run failed',
  summary: 'Pipeline failed',
};

describe('alert policy', () => {
  it('fires when trigger and severity match', () => {
    expect(evaluateAlert({ rule, event })).toEqual({
      shouldFire: true,
      dedupeKey: 'run_failed:run:run-1',
    });
  });

  it('skips disabled rules', () => {
    expect(
      evaluateAlert({ rule: { ...rule, enabled: false }, event }).reason,
    ).toBe('rule_disabled');
  });

  it('skips unrelated triggers', () => {
    expect(
      evaluateAlert({ rule, event: { ...event, trigger: 'health_down' } })
        .reason,
    ).toBe('trigger_mismatch');
  });

  it('supports a wildcard trigger', () => {
    expect(
      evaluateAlert({ rule: { ...rule, trigger: 'any' }, event }).shouldFire,
    ).toBe(true);
  });

  it('skips severities below the rule threshold', () => {
    expect(
      evaluateAlert({ rule, event: { ...event, severity: 'info' } }).reason,
    ).toBe('severity_below_threshold');
    expect(
      evaluateAlert({
        rule: { ...rule, severity: 'any' },
        event: { ...event, severity: 'info' },
      }).shouldFire,
    ).toBe(true);
  });

  it('dedupes repeats inside the cooldown window', () => {
    const now = new Date('2026-11-26T12:00:00Z');
    expect(
      evaluateAlert({
        rule,
        event,
        now,
        lastAlertAt: new Date('2026-11-26T11:45:00Z'),
      }).reason,
    ).toBe('in_cooldown');
    expect(
      evaluateAlert({
        rule,
        event,
        now,
        lastAlertAt: new Date('2026-11-26T11:00:00Z'),
      }).shouldFire,
    ).toBe(true);
  });

  it('uses a stable key per entity', () => {
    expect(dedupeKeyFor(event)).toBe(
      dedupeKeyFor({ ...event, title: 'Other' }),
    );
    expect(dedupeKeyFor({ ...event, entityId: 'run-2' })).not.toBe(
      dedupeKeyFor(event),
    );
  });

  it('ranks severities and filters channels', () => {
    expect(severityRank('critical')).toBeGreaterThan(severityRank('warning'));
    expect(channelsFor(rule)).toEqual(['in_app', 'slack']);
  });
});
