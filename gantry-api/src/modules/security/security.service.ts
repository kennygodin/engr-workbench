import { InjectQueue } from '@nestjs/bullmq';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  QUEUES,
  type SecurityJob,
} from '../../infrastructure/queue/queue.constants';
import { ActivityService } from '../activity';
import { RunsService } from '../runs/runs.service';
import { WorkspacesService } from '../workspaces';
import { scanRepository } from './security.rules';

/** Static security scanning (P7): secrets, SAST patterns and dependency hygiene. */
@Injectable()
export class SecurityService {
  private readonly logger = new Logger(SecurityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly runs: RunsService,
    private readonly activity: ActivityService,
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
