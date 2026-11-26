import { InjectQueue } from '@nestjs/bullmq';
import {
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
  ) {}

  /** Starts a scan: the report exists immediately and fills in when the worker finishes. */
  async start(repoId: string) {
    const repo = await this.prisma.repo.findUniqueOrThrow({
      where: { id: repoId },
    });
    if (repo.status !== 'ready')
      throw new ConflictException('Index the repo before scanning it');
    const report = await this.prisma.securityReport.create({
      data: { repoId, status: 'pending' },
    });
    await this.queue.add('scan', { reportId: report.id }, { jobId: report.id });
    return report;
  }

  /** Latest scan with its findings, highest severity first. */
  latest(repoId: string) {
    return this.prisma.securityReport.findFirst({
      where: { repoId },
      orderBy: { createdAt: 'desc' },
      include: {
        findings: {
          orderBy: [{ severity: 'asc' }, { category: 'asc' }, { file: 'asc' }],
        },
      },
    });
  }

  /**
   * Deployment gate (P11). A completed scan wins over a newer pending one so
   * re-scanning cannot hide known critical findings.
   */
  async gate(repoId: string): Promise<SecurityGateStatus> {
    const latest = await this.prisma.securityReport.findFirst({
      where: { repoId },
      orderBy: { createdAt: 'desc' },
      include: { findings: true },
    });
    const completed =
      latest?.status === 'completed'
        ? latest
        : await this.prisma.securityReport.findFirst({
            where: { repoId, status: 'completed' },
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
}
