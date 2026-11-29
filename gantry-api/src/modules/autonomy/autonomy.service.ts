import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { gantryConfig } from '../../config';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ActivityService } from '../activity';
import { RunsService } from '../runs/runs.service';
import type {
  ConfigureAutoFixDto,
  RecommendationActionDto,
  StartAutoFixDto,
} from './autonomy.dto';
import { buildRecommendations } from './autonomy-policy';
import { collectSignals, type SignalSnapshot } from './autonomy-signals';

/**
 * Recommendations from health/test/security/audit signals, plus a bounded
 * autonomous fix that creates an ordinary change run. The loop never opens a
 * PR: both human approval gates still apply, and a distinct checker/admin must
 * approve the PR (see the gate in RunsService).
 */
@Injectable()
export class AutonomyService {
  private readonly logger = new Logger(AutonomyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly runs: RunsService,
    @Inject(gantryConfig.KEY)
    private readonly config: ConfigType<typeof gantryConfig>,
  ) {}

  /** Recommendations, recent fixes and the effective caps for this repo. */
  async overview(repoId: string) {
    const repo = await this.findRepo(repoId);
    await this.refresh(repoId);
    const [recommendations, autoFixRuns] = await Promise.all([
      this.prisma.recommendation.findMany({
        where: { repoId },
        orderBy: [{ status: 'asc' }, { score: 'desc' }, { createdAt: 'desc' }],
        take: 50,
      }),
      this.prisma.autoFixRun.findMany({
        where: { repoId },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: {
          recommendation: {
            select: { title: true, source: true, severity: true },
          },
        },
      }),
    ]);
    return {
      repoId,
      policy: {
        enabled: this.config.autoFixEnabled && repo.autoFixEnabled,
        repoOptIn: repo.autoFixEnabled,
        defaultBranch: repo.workingBranch,
        pipelineMaxAttempts: this.config.pipelineMaxAttempts,
        maxAttempts: this.config.autoFixMaxAttempts,
        maxTurns: this.config.autoFixMaxTurns,
        maxCostUsd: this.config.autoFixMaxCostUsd,
        timeoutMs: this.config.autoFixTimeoutMs,
      },
      recommendations,
      autoFixRuns,
    };
  }

  /** Opt in or out per repo; the global switch can still disable the loop. */
  async configure(repoId: string, dto: ConfigureAutoFixDto) {
    const repo = await this.findRepo(repoId);
    if (dto.enabled === undefined) return this.overview(repoId);
    const updated = await this.prisma.repo.update({
      where: { id: repoId },
      data: { autoFixEnabled: dto.enabled },
    });
    await this.activity.log({
      repoId,
      actor: 'user',
      action: 'autofix.policy_updated',
      entityType: 'repo',
      entityId: repoId,
      summary: `Autonomous fixes ${dto.enabled ? 'enabled' : 'disabled'}`,
      before: { enabled: repo.autoFixEnabled },
      after: { enabled: updated.autoFixEnabled },
    });
    return this.overview(repoId);
  }

  /** Recomputes deterministic signals and upserts them without resetting decisions. */
  async refresh(repoId: string) {
    const repo = await this.findRepo(repoId);
    const [
      latestTestRun,
      baseline,
      staticReport,
      runtimeReport,
      auditReport,
      alerts,
      failedRuns,
    ] = await Promise.all([
      this.prisma.testSuiteRun.findFirst({
        where: { repoId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.testBaseline.findUnique({ where: { repoId } }),
      this.prisma.securityReport.findFirst({
        where: { repoId, kind: 'static' },
        orderBy: { createdAt: 'desc' },
        include: { findings: true },
      }),
      this.prisma.securityReport.findFirst({
        where: { repoId, kind: 'runtime' },
        orderBy: { createdAt: 'desc' },
        include: { findings: true },
      }),
      this.prisma.auditReport.findFirst({
        where: { repoId },
        orderBy: { createdAt: 'desc' },
        include: { items: { orderBy: { index: 'asc' } } },
      }),
      this.prisma.alert.findMany({
        where: { repoId },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.prisma.run.findMany({
        where: { repoId, kind: 'change', status: 'failed' },
        orderBy: { createdAt: 'desc' },
        take: 3,
      }),
    ]);

    const snapshot: SignalSnapshot = {
      repo: {
        id: repo.id,
        defaultBranch: repo.workingBranch,
        autoFixEnabled: repo.autoFixEnabled,
        lastHealthAt: repo.lastHealthAt,
        lastHealthStatus: repo.lastHealthStatus,
        lastHealthOutput: repo.lastHealthOutput,
        healthCheckUrl: repo.healthCheckUrl,
        healthCheckCommand: repo.healthCheckCommand,
      },
      latestTestRun,
      baseline,
      staticFindings: staticReport?.findings ?? [],
      runtimeFindings: runtimeReport?.findings ?? [],
      auditItems: auditReport?.items ?? [],
      alerts,
      failedRuns,
    };
    const recommendations = buildRecommendations(collectSignals(snapshot));
    const existing = await this.prisma.recommendation.findMany({
      where: { repoId },
      select: { id: true, dedupeKey: true },
    });
    const byKey = new Map(existing.map((row) => [row.dedupeKey, row.id]));

    for (const item of recommendations) {
      const data = {
        source: item.source,
        kind: item.kind,
        title: item.title,
        detail: item.detail,
        severity: item.severity,
        score: item.score,
        autoFixable: item.autoFixable,
        entityType: item.entityType,
        entityId: item.entityId,
      };
      const id = byKey.get(item.key);
      if (id) {
        await this.prisma.recommendation.update({ where: { id }, data });
      } else {
        await this.prisma.recommendation.create({
          data: { repoId, dedupeKey: item.key, ...data },
        });
      }
    }
    return recommendations.length;
  }

  /** Worker tick: refresh every ready repo. On demand by default. */
  async refreshAll() {
    const repos = await this.prisma.repo.findMany({
      where: { status: 'ready' },
      select: { id: true },
    });
    let total = 0;
    for (const repo of repos) total += await this.refresh(repo.id);
    return total;
  }

  async dismiss(repoId: string, id: string, dto: RecommendationActionDto) {
    const item = await this.findRecommendation(repoId, id);
    const updated = await this.prisma.recommendation.update({
      where: { id },
      data: { status: 'dismissed' },
    });
    await this.activity.log({
      repoId,
      actor: dto.actor?.trim() || 'user',
      action: 'recommendation.dismissed',
      entityType: 'recommendation',
      entityId: id,
      summary: `Dismissed recommendation: ${item.title}`,
    });
    return updated;
  }

  async accept(repoId: string, id: string, dto: RecommendationActionDto) {
    await this.findRecommendation(repoId, id);
    const updated = await this.prisma.recommendation.update({
      where: { id },
      data: { status: 'accepted' },
    });
    await this.activity.log({
      repoId,
      actor: dto.actor?.trim() || 'user',
      action: 'recommendation.accepted',
      entityType: 'recommendation',
      entityId: id,
      summary: `Accepted recommendation ${id.slice(0, 8)}`,
    });
    return updated;
  }

  /** Starts an ordinary change run with extra, capped fix attempts. */
  async startFix(repoId: string, id: string, dto: StartAutoFixDto) {
    const item = await this.findRecommendation(repoId, id);
    if (!item.autoFixable) {
      throw new ConflictException(
        'Derived alerts are informational; fix the underlying signal instead',
      );
    }
    if (!this.config.autoFixEnabled) {
      throw new ConflictException('Autonomous fixes are disabled');
    }
    const repo = await this.findRepo(repoId);
    if (!repo.autoFixEnabled) {
      throw new ConflictException(
        'Autonomous fixes are disabled for this repo',
      );
    }
    const actor = dto.actor?.trim() || 'user';
    const prompt = [
      `Autonomous fix for a ${item.source} signal: ${item.title}`,
      '',
      item.detail,
      '',
      'Make the smallest safe change that resolves the signal. Add or update tests where possible.',
      'Work only in the isolated gantry worktree. Do not commit, push or open a PR.',
    ].join('\n');
    const run = await this.runs.createChange({
      repoId,
      prompt,
      requestedBy: actor,
    });
    const autoFix = await this.prisma.autoFixRun.create({
      data: {
        repoId,
        recommendationId: id,
        runId: run.id,
        status: 'pending',
        maxAttempts: this.config.autoFixMaxAttempts,
        maxTurns: this.config.autoFixMaxTurns,
        maxCostUsd: this.config.autoFixMaxCostUsd,
        maxDurationMs: this.config.autoFixTimeoutMs,
        requestedBy: actor,
      },
    });
    await this.prisma.recommendation.update({
      where: { id },
      data: { status: 'accepted' },
    });
    await this.activity.log({
      repoId,
      actor,
      action: 'autofix.started',
      entityType: 'auto_fix_run',
      entityId: autoFix.id,
      summary: `Started a bounded fix for "${item.title}" (run ${run.id.slice(0, 8)})`,
      after: {
        runId: run.id,
        recommendationId: id,
        maxAttempts: this.config.autoFixMaxAttempts,
      },
    });
    this.logger.log(
      `Auto-fix ${autoFix.id} queued for ${repo.fullName} on run ${run.id}`,
    );
    return autoFix;
  }

  private async findRepo(repoId: string) {
    const repo = await this.prisma.repo.findUnique({ where: { id: repoId } });
    if (!repo) throw new NotFoundException('Repo not found');
    return repo;
  }

  private async findRecommendation(repoId: string, id: string) {
    const item = await this.prisma.recommendation.findFirst({
      where: { id, repoId },
    });
    if (!item) throw new NotFoundException('Recommendation not found');
    return item;
  }
}
