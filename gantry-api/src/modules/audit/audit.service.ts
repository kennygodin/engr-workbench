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
  type AuditJob,
} from '../../infrastructure/queue/queue.constants';
import { RunsService } from '../runs/runs.service';
import { WorkspacesService } from '../workspaces';
import { auditRepository } from './audit.rules';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly runs: RunsService,
    @InjectQueue(QUEUES.AUDIT) private readonly queue: Queue<AuditJob>,
  ) {}

  /** Starts a new audit: creates the report and enqueues the run. */
  async start(repoId: string) {
    const repo = await this.prisma.repo.findUniqueOrThrow({
      where: { id: repoId },
    });
    if (repo.status !== 'ready')
      throw new ConflictException('Index the repo before auditing');
    const report = await this.prisma.auditReport.create({
      data: { repoId },
    });
    await this.queue.add('run', { reportId: report.id }, { jobId: report.id });
    return report;
  }

  async latest(repoId: string) {
    return this.prisma.auditReport.findFirst({
      where: { repoId },
      orderBy: { createdAt: 'desc' },
      include: { items: { orderBy: { index: 'asc' } } },
    });
  }

  /** A change run for one audit row's recommendation; the normal pipeline takes it from there. */
  async assist(repoId: string, itemId: string) {
    const item = await this.prisma.auditItem.findUniqueOrThrow({
      where: { id: itemId },
      include: { report: { select: { repoId: true } } },
    });
    if (item.report.repoId !== repoId)
      throw new NotFoundException('Audit item not found');
    return this.runs.createChange({
      repoId,
      prompt: item.recommendation ?? '',
    });
  }

  async markFailed(reportId: string, message: string) {
    await this.prisma.auditReport
      .update({
        where: { id: reportId },
        data: { error: message.slice(0, 1000) },
      })
      .catch(() => undefined);
  }

  /**
   * Worker: read-only deterministic audit of the clone (P9). No model call or network
   * access, so a scorecard is always produced even when free models are rate-limited.
   */
  async runReport(reportId: string) {
    const report = await this.prisma.auditReport.findUniqueOrThrow({
      where: { id: reportId },
      include: { repo: true },
    });
    const clone = await this.workspaces.syncClone(report.repo);
    const result = await auditRepository(clone.path, {
      fullName: report.repo.fullName,
      buildCommand: report.repo.buildCommand,
      testCommand: report.repo.testCommand,
      healthCheckUrl: report.repo.healthCheckUrl,
      healthCheckCommand: report.repo.healthCheckCommand,
      deployCommand: report.repo.deployCommand,
    });
    await this.prisma.$transaction([
      this.prisma.auditReport.update({
        where: { id: reportId },
        data: { summary: result.summary, error: null },
      }),
      this.prisma.auditItem.deleteMany({ where: { reportId } }),
      this.prisma.auditItem.createMany({
        data: result.items.map((item, index) => ({ reportId, index, ...item })),
      }),
    ]);
    this.logger.log(
      `Audit for ${report.repo.fullName} saved with ${result.items.length} rows`,
    );
  }
}
