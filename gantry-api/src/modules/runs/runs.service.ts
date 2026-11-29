import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import type { Prisma, RunStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  PIPELINE_JOBS,
  QUEUES,
  type RunJob,
} from '../../infrastructure/queue/queue.constants';
import { planSchema } from '../agents';
import { ActivityService } from '../activity';
import { evaluateAutoFixPrGate } from '../autonomy/autonomy-policy';
import {
  canEditDiff,
  canEditPlan,
  validateDiffPatch,
} from '../catalog/structured-editing.policy';
import { RunStateService } from '../events';
import { evaluateApproval } from '../identity';
import { IdentityService } from '../identity';
import { WorkspacesService } from '../workspaces';
import { buildFunctionUpdatePrompt } from './function-update.prompt';
import type {
  ApproveDto,
  CreateChangeRunDto,
  EditDiffDto,
  EditPlanDto,
  FunctionUpdateDto,
} from './runs.dto';

/** Everything a person may still cancel: anything not finished with a PR or already done. */
const ACTIVE_OR_WAITING: RunStatus[] = [
  'queued',
  'indexing',
  'generating',
  'planning',
  'awaiting_plan_approval',
  'making',
  'checking',
  'verifying',
  'awaiting_change_approval',
  'opening_pr',
  'failed',
];

/** Statuses where a worker job is running and will clean up on cancel. */
const ACTIVE_JOB: RunStatus[] = [
  'queued',
  'planning',
  'making',
  'checking',
  'verifying',
  'opening_pr',
  'generating',
  'indexing',
];

const ACTIVE: RunStatus[] = [
  'queued',
  'indexing',
  'generating',
  'planning',
  'making',
  'checking',
  'verifying',
  'opening_pr',
];

/** A failed run whose change was approved and whose branch and worktree still exist. */
export function resumesAtPr(run: {
  changeApprovedAt: Date | null;
  branch: string | null;
  worktreePath: string | null;
  verifyPassed: boolean | null;
}) {
  return Boolean(
    run.changeApprovedAt &&
    run.branch &&
    run.worktreePath &&
    run.verifyPassed !== false,
  );
}

@Injectable()
export class RunsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly state: RunStateService,
    private readonly activity: ActivityService,
    private readonly identity: IdentityService,
    private readonly workspaces: WorkspacesService,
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
        baseBranch:
          dto.baseBranch && dto.baseBranch !== repo.workingBranch
            ? dto.baseBranch
            : null,
      },
    });
    await this.enqueue(run.id, PIPELINE_JOBS.PLAN);
    return run;
  }

  /** Structured "update a function" request turned into a normal change run. */
  async createFunctionUpdate(dto: FunctionUpdateDto) {
    const module = await this.prisma.module.findUnique({
      where: { id: dto.moduleId },
      select: { id: true, repoId: true, name: true, isDeleted: true },
    });
    if (!module || module.isDeleted)
      throw new NotFoundException('Module not found');
    const prompt = buildFunctionUpdatePrompt({
      moduleName: module.name,
      symbol: dto.symbol,
      file: dto.file,
      currentBehavior: dto.currentBehavior,
      desiredBehavior: dto.desiredBehavior,
      criteria: dto.criteria ?? [],
    });
    const run = await this.createChange({
      repoId: module.repoId,
      moduleId: module.id,
      prompt,
      requestedBy: dto.requestedBy,
    });
    await this.activity.log({
      repoId: module.repoId,
      actor: dto.requestedBy,
      action: 'function.update_requested',
      entityType: 'module',
      entityId: module.id,
      summary: `Requested a structured update of ${dto.symbol.trim()}`,
      after: asJson({ symbol: dto.symbol, file: dto.file ?? null, prompt }),
    });
    return run;
  }

  /** Human edits to the plan are stored and stamped before the approval gate. */
  async editPlan(id: string, dto: EditPlanDto) {
    const run = await this.expectStatus(id, 'awaiting_plan_approval');
    if (!canEditPlan(run.status))
      throw new ConflictException('The plan is no longer editable');
    const parsed = planSchema.safeParse(dto.plan);
    if (!parsed.success) {
      const detail = parsed.error.issues
        .map((issue) => issue.message)
        .join('; ');
      throw new BadRequestException(`Invalid plan: ${detail}`);
    }
    const actor = dto.actor?.trim() || 'user';
    await this.prisma.run.update({
      where: { id },
      data: {
        plan: parsed.data as Prisma.InputJsonValue,
        planEditedBy: actor,
        planEditedAt: new Date(),
      },
    });
    await this.activity.log({
      repoId: run.repoId,
      actor,
      action: 'plan.edited',
      entityType: 'run',
      entityId: id,
      summary: `Edited the plan for run ${id.slice(0, 8)}`,
      before: asJson(run.plan),
      after: asJson(parsed.data),
    });
    return this.get(id);
  }

  /** Human edits to the review diff are stamped and checked against the base; they reach the branch when the PR opens. */
  async editDiff(id: string, dto: EditDiffDto) {
    const run = await this.expectStatus(id, 'awaiting_change_approval');
    if (!canEditDiff(run.status))
      throw new ConflictException('The diff is no longer editable');
    const validation = validateDiffPatch(dto.diff);
    if (!validation.ok) throw new BadRequestException(validation.reason);
    // It must apply to the base commit, or it can't be what gets pushed.
    if (run.worktreePath && run.baseSha) {
      try {
        await this.workspaces.checkPatch(
          run.worktreePath,
          run.baseSha,
          dto.diff,
        );
      } catch (error) {
        throw new BadRequestException(
          `The edited diff does not apply: ${error instanceof Error ? error.message.split('\n').slice(-2).join(' ') : String(error)}`,
        );
      }
    }
    const actor = dto.actor?.trim() || 'user';
    await this.prisma.run.update({
      where: { id },
      data: {
        diff: dto.diff.trim(),
        diffEditedBy: actor,
        diffEditedAt: new Date(),
      },
    });
    await this.activity.log({
      repoId: run.repoId,
      actor,
      action: 'diff.edited',
      entityType: 'run',
      entityId: id,
      summary: `Edited the review diff for run ${id.slice(0, 8)}`,
      before: { diff: run.diff ?? '' },
      after: { diff: dto.diff.trim() },
    });
    return this.get(id);
  }

  async approvePlan(id: string, dto: ApproveDto) {
    const run = await this.expectStatus(id, 'awaiting_plan_approval');
    const approver = await this.authorize(id, run.repoId, run.requestedBy, dto);
    await this.claimOrConflict(id, 'awaiting_plan_approval');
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
    await this.claimOrConflict(id, 'awaiting_plan_approval');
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
        defaultBranch: run.baseBranch ?? run.repo.workingBranch,
      });
      if (!decision.allowed) throw new ForbiddenException(decision.reason);
    }
    await this.claimOrConflict(id, 'awaiting_change_approval');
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
    const cancelled = await this.state.claim(
      id,
      ACTIVE_OR_WAITING,
      'cancelled',
    );
    if (!cancelled) throw new ConflictException('Run already finished');
    await this.state.setStatus(id, 'cancelled');
    // A job in flight cleans up itself once it stops; a run waiting for approval has no job.
    if (run.worktreePath && !ACTIVE_JOB.includes(run.status)) {
      await this.workspaces
        .removeWorktree(run.repo.fullName, id)
        .catch(() => undefined);
    }
    return this.get(id);
  }

  /** Retries a failed change run from the last safe point: re-plan if there is no plan, else re-execute. */
  async retry(id: string) {
    const run = await this.expectStatus(id, 'failed');
    if (run.kind !== 'change')
      throw new ConflictException('Only change runs can be retried here');
    await this.claimOrConflict(id, 'failed');
    // The change was approved and its branch is still there: only the PR step failed (GitHub
    // down, a timeout), so resume there instead of paying for the maker and checker again.
    if (resumesAtPr(run)) {
      await this.state.setStatus(id, 'queued', { error: null });
      await this.enqueue(id, PIPELINE_JOBS.OPEN_PR);
      return this.get(id);
    }
    await this.state.setStatus(id, 'queued', {
      error: null,
      attempt: 0,
      // A new attempt needs a new approval of its result.
      changeApprovedAt: null,
    });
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

  /** Takes the run out of `status` atomically; the loser of a double click gets a conflict. */
  private async claimOrConflict(id: string, status: RunStatus) {
    if (!(await this.state.claim(id, [status], 'queued')))
      throw new ConflictException(`Run is no longer ${status}`);
  }

  private enqueue(runId: string, job: string) {
    return this.pipeline.add(
      job,
      { runId },
      { jobId: `${runId}:${job}:${Date.now()}` },
    );
  }
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}
