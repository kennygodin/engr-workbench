import { InjectQueue } from '@nestjs/bullmq';
import {
  ConflictException,
  ForbiddenException,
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
import { evaluateAutoFixPrGate } from '../autonomy/autonomy-policy';
import { RunStateService } from '../events';
import { evaluateApproval } from '../identity';
import { IdentityService } from '../identity';
import type { ApproveDto, CreateChangeRunDto } from './runs.dto';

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
    private readonly identity: IdentityService,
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
        autoFixRuns: { orderBy: { createdAt: 'desc' }, take: 1 },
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
        requestedBy: dto.requestedBy?.trim() || 'user',
      },
    });
    await this.enqueue(run.id, PIPELINE_JOBS.PLAN);
    return run;
  }

  async approvePlan(id: string, dto: ApproveDto) {
    const run = await this.expectStatus(id, 'awaiting_plan_approval');
    const approver = await this.authorize(id, run.repoId, run.requestedBy, dto);
    await this.activity.log({
      repoId: run.repoId,
      actor: approver.name,
      action: 'plan.approved',
      entityType: 'run',
      entityId: id,
      summary: `Approved the plan for run ${id.slice(0, 8)}`,
      after: { approver: approver.name, role: approver.role },
    });
    await this.state.setStatus(id, 'queued', {
      approver: { connect: { id: approver.id } },
      approvedAt: new Date(),
      planApprovedAt: new Date(),
    });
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

  async approveChange(id: string, dto: ApproveDto) {
    const run = await this.expectStatus(id, 'awaiting_change_approval');
    const autoFix = run.autoFixRuns[0] ?? null;
    if (autoFix && dto.override) {
      throw new ForbiddenException(
        'An autonomous fix cannot use an approval override',
      );
    }
    const approver = await this.authorize(id, run.repoId, run.requestedBy, dto);
    if (autoFix) {
      // No override path: a distinct checker/admin must approve the prepared fix.
      const decision = evaluateAutoFixPrGate({
        requester: run.requestedBy,
        approver: approver.name,
        approverRole: approver.role,
        planApprovedAt: run.planApprovedAt,
        changeApprovedAt: new Date(),
        checkerApproved: autoFix.checkerApproved,
        verifyPassed: run.verifyPassed,
        branch: run.branch ?? '',
        defaultBranch: run.repo.defaultBranch,
      });
      if (!decision.allowed) throw new ForbiddenException(decision.reason);
    }
    await this.activity.log({
      repoId: run.repoId,
      actor: approver.name,
      action: 'change.approved',
      entityType: 'run',
      entityId: id,
      summary: `Approved the change for run ${id.slice(0, 8)}`,
      after: { approver: approver.name, role: approver.role },
    });
    await this.state.setStatus(id, 'queued', {
      approver: { connect: { id: approver.id } },
      approvedAt: new Date(),
      changeApprovedAt: new Date(),
    });
    if (autoFix) {
      await this.prisma.autoFixRun.update({
        where: { id: autoFix.id },
        data: { approvedBy: approver.name, approvedAt: new Date() },
      });
    }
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

  /** Resolves the approver, enforces four-eyes and records any override. */
  private async authorize(
    id: string,
    repoId: string,
    requestedBy: string | null,
    dto: ApproveDto,
  ) {
    const approver = await this.identity.resolve(dto.approvedBy);
    const decision = evaluateApproval({
      requester: requestedBy,
      approver: approver.name,
      approverRole: approver.role,
      override: dto.override,
      reason: dto.reason,
    });
    if (!decision.allowed) throw new ForbiddenException(decision.message);
    if (decision.overrideApplied) {
      await this.activity.log({
        repoId,
        actor: approver.name,
        action: 'approval.override',
        entityType: 'run',
        entityId: id,
        summary: `Four-eyes override by ${approver.name}: ${dto.reason?.trim()}`,
        before: { requester: requestedBy || 'user', approver: approver.name },
        after: { override: true, reason: dto.reason?.trim() },
      });
    }
    return approver;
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
