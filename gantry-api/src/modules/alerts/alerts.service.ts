import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ActivityService } from '../activity';
import { NotificationsService } from '../notifications';
import {
  channelsFor,
  dedupeKeyFor,
  evaluateAlert,
  type AlertEvent,
} from './alert-policy';
import type {
  CreateAlertRuleDto,
  ResolveAlertDto,
  UpdateAlertRuleDto,
} from './alerts.dto';

/** CRUD for alert rules plus the single entry point that turns events into alerts. */
@Injectable()
export class AlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
  ) {}

  listRules(repoId: string) {
    return this.prisma.alertRule.findMany({
      where: { repoId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createRule(repoId: string, dto: CreateAlertRuleDto) {
    const rule = await this.prisma.alertRule.create({
      data: {
        repoId,
        name: dto.name.trim(),
        trigger: dto.trigger,
        severity: dto.severity ?? 'any',
        channels: dto.channels ?? ['in_app'],
        cooldownMinutes: dto.cooldownMinutes ?? 30,
        enabled: dto.enabled ?? true,
      },
    });
    await this.activity.log({
      repoId,
      actor: 'user',
      action: 'alert.rule_created',
      entityType: 'alert_rule',
      entityId: rule.id,
      summary: `Alert rule "${rule.name}" created for ${rule.trigger}`,
      after: { trigger: rule.trigger, severity: rule.severity },
    });
    return rule;
  }

  async updateRule(repoId: string, ruleId: string, dto: UpdateAlertRuleDto) {
    await this.expectRule(repoId, ruleId);
    const rule = await this.prisma.alertRule.update({
      where: { id: ruleId },
      data: dto,
    });
    await this.activity.log({
      repoId,
      actor: 'user',
      action: 'alert.rule_updated',
      entityType: 'alert_rule',
      entityId: rule.id,
      summary: `Alert rule "${rule.name}" updated`,
      after: dto as Prisma.InputJsonValue,
    });
    return rule;
  }

  async deleteRule(repoId: string, ruleId: string) {
    const rule = await this.expectRule(repoId, ruleId);
    await this.prisma.alertRule.delete({ where: { id: ruleId } });
    await this.activity.log({
      repoId,
      actor: 'user',
      action: 'alert.rule_deleted',
      entityType: 'alert_rule',
      entityId: ruleId,
      summary: `Alert rule "${rule.name}" deleted`,
    });
    return { deleted: true };
  }

  listAlerts(repoId: string, limit = 50) {
    return this.prisma.alert.findMany({
      where: { repoId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async resolveAlert(repoId: string, alertId: string, dto: ResolveAlertDto) {
    const alert = await this.prisma.alert.findFirst({
      where: { id: alertId, repoId },
    });
    if (!alert) throw new NotFoundException('Alert not found for this repo');
    const resolved = await this.prisma.alert.update({
      where: { id: alertId },
      data: { status: 'resolved', resolvedAt: new Date() },
    });
    await this.activity.log({
      repoId,
      actor: dto.actor,
      action: 'alert.resolved',
      entityType: 'alert',
      entityId: alertId,
      summary: `Resolved alert: ${alert.title}`,
      after: { reason: dto.reason?.trim() || null },
    });
    return resolved;
  }

  /**
   * Fires the first matching rule for an event. Repeats of the same entity are
   * suppressed for the rule's cooldown window; Slack delivery is best effort.
   */
  async emit(event: AlertEvent & { actor?: string }) {
    const rules = await this.prisma.alertRule.findMany({
      where: { repoId: event.repoId, enabled: true },
    });
    if (rules.length === 0) return null;
    const dedupeKey = dedupeKeyFor(event);

    for (const rule of rules) {
      // Cooldowns are per rule: a different rule may still fire for the same entity.
      const last = await this.prisma.alert.findFirst({
        where: { repoId: event.repoId, ruleId: rule.id, dedupeKey },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      const decision = evaluateAlert({
        rule,
        event,
        lastAlertAt: last?.createdAt,
      });
      if (!decision.shouldFire) continue;

      const alert = await this.prisma.alert.create({
        data: {
          repoId: event.repoId,
          ruleId: rule.id,
          trigger: event.trigger,
          severity: event.severity,
          title: event.title.slice(0, 200),
          summary: event.summary.slice(0, 2000),
          entityType: event.entityType,
          entityId: event.entityId,
          dedupeKey,
          channels: channelsFor(rule),
          data: (event.data ?? {}) as Prisma.InputJsonValue,
        },
      });
      await this.activity.log({
        repoId: event.repoId,
        actor: event.actor ?? 'system',
        action: 'alert.fired',
        entityType: 'alert',
        entityId: alert.id,
        summary: `${event.title}: ${event.summary.slice(0, 160)}`,
        after: {
          trigger: event.trigger,
          severity: event.severity,
          channels: alert.channels,
          dedupeKey,
        },
      });
      if (alert.channels.includes('slack')) {
        const repo = await this.prisma.repo.findUnique({
          where: { id: event.repoId },
          select: { fullName: true },
        });
        void this.notifications.alert({
          title: event.title,
          summary: event.summary,
          severity: event.severity,
          repo: repo?.fullName,
        });
      }
      return alert;
    }
    return null;
  }

  private async expectRule(repoId: string, ruleId: string) {
    const rule = await this.prisma.alertRule.findFirst({
      where: { id: ruleId, repoId },
    });
    if (!rule)
      throw new NotFoundException('Alert rule not found for this repo');
    return rule;
  }
}
