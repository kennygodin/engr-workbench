import { InjectQueue } from '@nestjs/bullmq';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import type { RunStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  PIPELINE_JOBS,
  QUEUES,
  type RunJob,
} from '../../infrastructure/queue/queue.constants';
import { ActivityService } from '../activity';
import { RunStateService } from '../events';
import type { CreateChangeRunDto } from './runs.dto';

const ACTIVE: RunStatus[] = [
  'queued',
  'indexing',
  'planning',
  'making',
  'checking',
  'verifying',
  'opening_pr',
];

@Injectable()
export class RunsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly state: RunStateService,
    private readonly activity: ActivityService,
    @InjectQueue(QUEUES.PIPELINE) private readonly pipeline: Queue<RunJob>,
  ) {}

  list(filter: { repoId?: string; moduleId?: string }) {
    return this.prisma.run.findMany({
      where: filter,
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        repo: { select: { fullName: true } },
        module: { select: { name: true } },
      },
    });
  }

  async get(id: string) {
    const run = await this.prisma.run.findUnique({
      where: { id },
      include: {
        repo: true,
        module: true,
        steps: { orderBy: { startedAt: 'asc' } },
      },
    });
    if (!run) throw new NotFoundException('Run not found');
    return run;
  }

  async createChange(dto: CreateChangeRunDto) {
    const repo = await this.prisma.repo.findUnique({
      where: { id: dto.repoId },
    });
    if (!repo) throw new NotFoundException('Repo not found');
    if (repo.status !== 'ready')
      throw new ConflictException('Index the repo before requesting changes');
    const run = await this.prisma.run.create({
      data: {
        repoId: dto.repoId,
        moduleId: dto.moduleId,
        kind: 'change',
        prompt: dto.prompt,
      },
    });
    await this.enqueue(run.id, PIPELINE_JOBS.PLAN);
    return run;
  }

  async approvePlan(id: string, approvedBy?: string) {
    const run = await this.expectStatus(id, 'awaiting_plan_approval');
    await this.activity.log({
      repoId: run.repoId,
      actor: approvedBy,
      action: 'plan.approved',
      entityType: 'run',
      entityId: id,
      summary: `Approved the plan for run ${id.slice(0, 8)}`,
    });
    await this.state.setStatus(
      id,
      'queued',
      approvedBy ? { approver: { connect: { id: approvedBy } } } : {},
    );
    await this.enqueue(id, PIPELINE_JOBS.EXECUTE);
    return this.get(id);
  }

  /** Sends the plan back to the planner with the person's feedback. */
  async revisePlan(id: string, feedback: string) {
    await this.expectStatus(id, 'awaiting_plan_approval');
    await this.state.setStatus(id, 'queued', { planFeedback: feedback });
    await this.enqueue(id, PIPELINE_JOBS.PLAN);
    return this.get(id);
  }

  async approveChange(id: string, approvedBy?: string) {
    const run = await this.expectStatus(id, 'awaiting_change_approval');
    await this.activity.log({
      repoId: run.repoId,
      actor: approvedBy,
      action: 'change.approved',
      entityType: 'run',
      entityId: id,
      summary: `Approved the change for run ${id.slice(0, 8)}`,
    });
    await this.state.setStatus(
      id,
      'queued',
      approvedBy ? { approver: { connect: { id: approvedBy } } } : {},
    );
    await this.enqueue(id, PIPELINE_JOBS.OPEN_PR);
    return this.get(id);
  }

  async cancel(id: string) {
    const run = await this.get(id);
    if (['pr_opened', 'completed', 'cancelled'].includes(run.status)) {
      throw new ConflictException(`Run is already ${run.status}`);
    }
    await this.state.setStatus(id, 'cancelled');
    return this.get(id);
  }

  /** Retries a failed change run from the last safe point: re-plan if there is no plan, else re-execute. */
  async retry(id: string) {
    const run = await this.expectStatus(id, 'failed');
    if (run.kind !== 'change')
      throw new ConflictException('Only change runs can be retried here');
    await this.state.setStatus(id, 'queued', { error: null, attempt: 0 });
    await this.enqueue(
      id,
      run.plan ? PIPELINE_JOBS.EXECUTE : PIPELINE_JOBS.PLAN,
    );
    return this.get(id);
  }

  isActive(status: RunStatus) {
    return ACTIVE.includes(status);
  }

  private async expectStatus(id: string, status: RunStatus) {
    const run = await this.get(id);
    if (run.status !== status) {
      throw new ConflictException(`Run is ${run.status}, expected ${status}`);
    }
    return run;
  }

  private enqueue(runId: string, job: string) {
    return this.pipeline.add(
      job,
      { runId },
      { jobId: `${runId}:${job}:${Date.now()}` },
    );
  }
}
