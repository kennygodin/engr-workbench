import { InjectQueue } from '@nestjs/bullmq';
import {
  ConflictException,
  Inject,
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
import {
  AGENT_ADAPTER,
  auditSchema,
  toOutputSchema,
  type AgentAdapter,
} from '../agents';
import { RunsService } from '../runs/runs.service';
import { WorkspacesService } from '../workspaces';
import { AUDIT_INSTRUCTIONS, auditPrompt } from './audit.prompts';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly runs: RunsService,
    @Inject(AGENT_ADAPTER) private readonly agent: AgentAdapter,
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

  /** Worker: audit the clone and save the report's items. */
  async runReport(reportId: string) {
    const report = await this.prisma.auditReport.findUniqueOrThrow({
      where: { id: reportId },
      include: { repo: true },
    });
    const clone = await this.workspaces.syncClone(report.repo);
    const result = await this.agent.run({
      role: 'audit',
      cwd: clone.path,
      prompt: auditPrompt(report.repo.fullName),
      instructions: AUDIT_INSTRUCTIONS,
      outputSchema: toOutputSchema(auditSchema),
      effort: 'medium',
      onEvent: () => {},
    });
    if (!result.ok) throw new Error(`Audit failed: ${result.summary}`);
    const parsed = auditSchema.safeParse(result.structured);
    if (!parsed.success) {
      throw new Error(
        `Audit output did not match the schema: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`,
      );
    }
    await this.prisma.$transaction([
      this.prisma.auditItem.deleteMany({ where: { reportId } }),
      this.prisma.auditItem.createMany({
        data: parsed.data.items.map((item, index) => ({
          reportId,
          index,
          ...item,
        })),
      }),
    ]);
    this.logger.log(
      `Audit for ${report.repo.fullName} saved with ${parsed.data.items.length} rows`,
    );
  }
}
