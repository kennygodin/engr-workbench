import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Queue } from 'bullmq';
import { gantryConfig } from '../../config';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AlertsService } from '../alerts';
import {
  QUEUES,
  type RuntimeSecurityJob,
  type SecurityJob,
} from '../../infrastructure/queue/queue.constants';
import { ActivityService } from '../activity';
import { RunsService } from '../runs/runs.service';
import { WorkspacesService } from '../workspaces';
import {
  evaluateSecurityGate,
  type GateDecision,
} from './security-gate-policy';
import { scanRepository } from './security.rules';
import type { IgnoreSecurityFindingDto } from './security.dto';
import {
  evaluateDependencyManifest,
  evaluateRuntimeResponse,
  type RuntimeFinding,
} from './runtime-security.rules';
import type { StartRuntimeCheckDto } from './runtime-security.dto';

export type SecurityGateStatus = GateDecision & {
  report: {
    id: string;
    status: string;
    createdAt: Date;
    scannedSha: string | null;
    summary: string | null;
  } | null;
};

/** Static security scanning (P7): secrets, SAST patterns and dependency hygiene. */
@Injectable()
export class SecurityService {
  private readonly logger = new Logger(SecurityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly runs: RunsService,
    private readonly activity: ActivityService,
    private readonly alerts: AlertsService,
    @Inject(gantryConfig.KEY)
    private readonly config: ConfigType<typeof gantryConfig>,
    @InjectQueue(QUEUES.SECURITY) private readonly queue: Queue<SecurityJob>,
    @InjectQueue(QUEUES.RUNTIME_SECURITY)
    private readonly runtimeQueue: Queue<RuntimeSecurityJob>,
  ) {}

  /** Starts a scan: the report exists immediately and fills in when the worker finishes. */
  async start(repoId: string) {
    const repo = await this.prisma.repo.findUniqueOrThrow({
      where: { id: repoId },
    });
    if (repo.status !== 'ready')
      throw new ConflictException('Index the repo before scanning it');
    const report = await this.prisma.securityReport.create({
      data: { repoId, kind: 'static', status: 'pending' },
    });
    await this.queue.add('scan', { reportId: report.id }, { jobId: report.id });
    return report;
  }

  /**
   * Latest static scan with its findings, highest severity first. Runtime
   * reports have their own endpoint and never appear here (P12).
   */
  latest(repoId: string) {
    return this.prisma.securityReport.findFirst({
      where: { repoId, kind: 'static' },
      orderBy: { createdAt: 'desc' },
      include: {
        findings: {
          orderBy: [{ severity: 'asc' }, { category: 'asc' }, { file: 'asc' }],
        },
      },
    });
  }

  /** Starts a live URL check (P12). Overrides are for one check only. */
  async startRuntime(repoId: string, dto?: StartRuntimeCheckDto) {
    const repo = await this.prisma.repo.findUniqueOrThrow({
      where: { id: repoId },
      select: { runtimeCheckUrl: true, healthCheckUrl: true },
    });
    const targetUrl = this.resolveRuntimeTarget(repo, dto?.targetUrl);
    const report = await this.prisma.securityReport.create({
      data: { repoId, kind: 'runtime', status: 'pending', targetUrl },
    });
    await this.runtimeQueue.add(
      'check',
      { reportId: report.id },
      { jobId: report.id },
    );
    await this.activity.log({
      repoId,
      actor: dto?.targetUrl ? 'user' : 'system',
      action: 'security.runtime_check_started',
      entityType: 'security_report',
      entityId: report.id,
      summary: `Runtime check started for ${targetUrl}`,
    });
    return report;
  }

  /** Latest runtime check with its findings, highest severity first. */
  latestRuntime(repoId: string) {
    return this.prisma.securityReport.findFirst({
      where: { repoId, kind: 'runtime' },
      orderBy: { createdAt: 'desc' },
      include: {
        findings: {
          orderBy: [{ severity: 'asc' }, { category: 'asc' }, { title: 'asc' }],
        },
      },
    });
  }

  /** Called by the worker's scheduler; skips repos already being checked. */
  async startScheduledChecks() {
    const repos = await this.prisma.repo.findMany({
      where: { runtimeCheckEnabled: true },
      select: {
        id: true,
        runtimeCheckUrl: true,
        healthCheckUrl: true,
      },
    });
    for (const repo of repos) {
      if (!repo.runtimeCheckUrl?.trim() && !repo.healthCheckUrl?.trim())
        continue;
      const inFlight = await this.prisma.securityReport.findFirst({
        where: {
          repoId: repo.id,
          kind: 'runtime',
          status: { in: ['pending', 'scanning'] },
        },
        select: { id: true },
      });
      if (inFlight) continue;
      try {
        await this.startRuntime(repo.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `Scheduled runtime check skipped for ${repo.id}: ${message}`,
        );
      }
    }
  }

  /**
   * Deployment gate (P11). Only static scans count; runtime findings are live
   * environment signals and must not block a deploy (P12).
   */
  async gate(repoId: string): Promise<SecurityGateStatus> {
    const latest = await this.prisma.securityReport.findFirst({
      where: { repoId, kind: 'static' },
      orderBy: { createdAt: 'desc' },
      include: { findings: true },
    });
    const completed =
      latest?.status === 'completed'
        ? latest
        : await this.prisma.securityReport.findFirst({
            where: { repoId, kind: 'static', status: 'completed' },
            orderBy: { createdAt: 'desc' },
            include: { findings: true },
          });
    const decision = evaluateSecurityGate(completed ?? latest, {
      minSeverity: this.config.securityGateMinSeverity,
      requireScan: this.config.securityGateRequireScan,
    });
    return {
      ...decision,
      report: latest
        ? {
            id: latest.id,
            status: latest.status,
            createdAt: latest.createdAt,
            scannedSha: latest.scannedSha,
            summary: latest.summary,
          }
        : null,
    };
  }

  /** Shared guard for manual deploy, rollback and the post-PR pipeline deploy. */
  async assertDeployAllowed(repoId: string) {
    const gate = await this.gate(repoId);
    if (!gate.allowed) {
      throw new ForbiddenException(`Deployment blocked: ${gate.reason}`);
    }
    return gate;
  }

  /** Dismiss or restore a false positive; the reason lands in the activity log. */
  async ignoreFinding(
    repoId: string,
    findingId: string,
    dto: IgnoreSecurityFindingDto,
  ) {
    const finding = await this.prisma.securityFinding.findUnique({
      where: { id: findingId },
      select: {
        id: true,
        title: true,
        report: { select: { repoId: true } },
      },
    });
    if (!finding || finding.report.repoId !== repoId) {
      throw new NotFoundException('Security finding not found');
    }
    const ignored = dto.ignored ?? true;
    const updated = await this.prisma.securityFinding.update({
      where: { id: findingId },
      data: {
        ignored,
        ignoredAt: ignored ? new Date() : null,
      },
    });
    await this.activity.log({
      repoId,
      actor: dto.actor,
      action: ignored
        ? 'security.finding_ignored'
        : 'security.finding_restored',
      entityType: 'security_finding',
      entityId: findingId,
      summary: `${ignored ? 'Ignored' : 'Restored'} finding: ${finding.title}`,
      after: { reason: dto.reason?.trim() || null },
    });
    return updated;
  }

  /** Turns a finding into a normal change run; the existing pipeline plans and fixes it. */
  async assist(repoId: string, findingId: string) {
    const finding = await this.prisma.securityFinding.findUniqueOrThrow({
      where: { id: findingId },
      include: { report: { select: { repoId: true } } },
    });
    if (finding.report.repoId !== repoId)
      throw new NotFoundException('Security finding not found');
    return this.runs.createChange({
      repoId,
      prompt:
        finding.recommendation?.trim() ||
        `${finding.title}: ${finding.description}`,
    });
  }

  /** Worker entry point: scan the clone and persist a deterministic report. */
  async runScan(reportId: string) {
    const report = await this.prisma.securityReport.findUniqueOrThrow({
      where: { id: reportId },
      include: { repo: true },
    });
    await this.prisma.securityReport.update({
      where: { id: reportId },
      data: { status: 'scanning', error: null },
    });

    try {
      const clone = await this.workspaces.syncClone(report.repo);
      const result = await scanRepository(clone.path);
      await this.prisma.$transaction([
        this.prisma.securityFinding.deleteMany({ where: { reportId } }),
        this.prisma.securityFinding.createMany({
          data: result.findings.map((finding) => ({ reportId, ...finding })),
        }),
        this.prisma.securityReport.update({
          where: { id: reportId },
          data: {
            status: 'completed',
            summary: result.summary,
            scannedSha: clone.sha,
            error: null,
          },
        }),
      ]);
      await this.activity.log({
        repoId: report.repoId,
        actor: 'system',
        action: 'security.scan_completed',
        entityType: 'security_report',
        entityId: reportId,
        summary: result.summary,
        after: {
          findings: result.findings.length,
          filesScanned: result.filesScanned,
        },
      });
      const critical = result.findings.filter(
        (finding) => finding.severity === 'critical',
      );
      if (critical.length > 0) {
        void this.alerts.emit({
          trigger: 'critical_finding',
          severity: 'critical',
          repoId: report.repoId,
          entityType: 'security_report',
          entityId: reportId,
          title: `${critical.length} critical security finding(s)`,
          summary: critical
            .slice(0, 3)
            .map((finding) => finding.title)
            .join('; '),
          data: { reportId, count: critical.length },
        });
      }
      this.logger.log(
        `Security scan for ${report.repo.fullName}: ${result.summary}`,
      );
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.securityReport.update({
        where: { id: reportId },
        data: { status: 'failed', error: message },
      });
      throw error;
    }
  }

  /** Worker entry point: fetch the live target and persist deterministic findings. */
  async runRuntimeCheck(reportId: string) {
    const report = await this.prisma.securityReport.findUniqueOrThrow({
      where: { id: reportId },
      include: { repo: true },
    });
    const targetUrl =
      report.targetUrl ?? this.resolveRuntimeTarget(report.repo);
    await this.prisma.securityReport.update({
      where: { id: reportId },
      data: { status: 'scanning', error: null, targetUrl },
    });

    try {
      const response = await this.fetchRuntimeTarget(targetUrl);
      let findings: RuntimeFinding[] = evaluateRuntimeResponse(response);

      if (new URL(response.url).pathname.endsWith('/package.json')) {
        findings = [...findings, ...evaluateDependencyManifest(response.body)];
      } else {
        // A manifest at the site root lets the offline advisory catalog run
        // without a paid CVE service. Missing manifests are not findings.
        try {
          const manifestUrl = new URL('/package.json', response.url).toString();
          const manifest = await this.fetchRuntimeTarget(manifestUrl, 5000);
          if (manifest.status < 400)
            findings = [
              ...findings,
              ...evaluateDependencyManifest(manifest.body),
            ];
        } catch {
          // No exposed manifest: the header/body rules still apply.
        }
      }

      const summary = `Runtime check of ${targetUrl}: ${
        findings.length ? `${findings.length} finding(s)` : 'no findings'
      }`;
      await this.prisma.$transaction([
        this.prisma.securityFinding.deleteMany({ where: { reportId } }),
        this.prisma.securityFinding.createMany({
          data: findings.map((finding) => ({
            reportId,
            category: finding.category,
            severity: finding.severity,
            title: finding.title,
            description: finding.description,
            file: null,
            line: null,
            evidence: finding.evidence,
            recommendation: finding.recommendation,
          })),
        }),
        this.prisma.securityReport.update({
          where: { id: reportId },
          data: {
            status: 'completed',
            summary,
            targetUrl: response.url,
            error: null,
          },
        }),
      ]);
      await this.activity.log({
        repoId: report.repoId,
        actor: 'system',
        action: 'security.runtime_check_completed',
        entityType: 'security_report',
        entityId: reportId,
        summary,
        after: {
          kind: 'runtime',
          targetUrl: response.url,
          findings: findings.length,
        },
      });
      const critical = findings.filter(
        (finding) => finding.severity === 'critical',
      );
      if (critical.length > 0) {
        void this.alerts.emit({
          trigger: 'critical_finding',
          severity: 'critical',
          repoId: report.repoId,
          entityType: 'security_report',
          entityId: reportId,
          title: `${critical.length} critical runtime finding(s)`,
          summary: critical
            .slice(0, 3)
            .map((finding) => finding.title)
            .join('; '),
          data: { reportId, kind: 'runtime', count: critical.length },
        });
      }
      this.logger.log(`Runtime check for ${report.repo.fullName}: ${summary}`);
      return { findings, summary };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.securityReport.update({
        where: { id: reportId },
        data: { status: 'failed', error: message },
      });
      throw error;
    }
  }

  private resolveRuntimeTarget(
    repo: { runtimeCheckUrl: string | null; healthCheckUrl: string | null },
    override?: string,
  ): string {
    const raw =
      override?.trim() ||
      repo.runtimeCheckUrl?.trim() ||
      repo.healthCheckUrl?.trim();
    if (!raw)
      throw new ConflictException(
        'Set a runtime check URL or health check URL first',
      );
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new BadRequestException(`Invalid runtime check URL: ${raw}`);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:')
      throw new BadRequestException('Runtime check URL must use http or https');
    return url.toString();
  }

  private async fetchRuntimeTarget(url: string, timeoutMs = 10_000) {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const headers: Record<string, string | string[] | undefined> = {};
    response.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });
    return {
      url: response.url || url,
      status: response.status,
      headers,
      body: await response.text(),
    };
  }
}
