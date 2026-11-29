import { Injectable } from '@nestjs/common';
import type {
  Prisma,
  RunStatus,
  StepRole,
} from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AlertsService } from '../alerts';
import { NotificationsService } from '../notifications';
import { RunEventsService } from './run-events.service';

const STATUS_LABELS: Record<RunStatus, string> = {
  queued: 'Queued',
  indexing: 'Indexing',
  generating: 'Generating requirements',
  planning: 'Planning',
  awaiting_plan_approval: 'Waiting for plan approval',
  making: 'Maker is writing the change',
  checking: 'Checker is reviewing',
  verifying: 'Running build and tests',
  awaiting_change_approval: 'Waiting for change approval',
  opening_pr: 'Opening pull request',
  pr_opened: 'Pull request opened',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

/** Status, step and cost changes for a run. Every change is also written to the live log. */
@Injectable()
export class RunStateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: RunEventsService,
    private readonly notifications: NotificationsService,
    private readonly alerts: AlertsService,
  ) {}

  async setStatus(
    runId: string,
    status: RunStatus,
    extra: Prisma.RunUpdateInput = {},
  ) {
    const run = await this.prisma.run.update({
      where: { id: runId },
      data: { ...extra, status },
    });
    await this.events.emit(runId, {
      type: 'status',
      message: STATUS_LABELS[status],
      data: { status },
    });
    void this.notifications.run(runId, status);
    if (status === 'failed') {
      void this.alerts.emit({
        trigger: 'run_failed',
        severity: 'critical',
        repoId: run.repoId,
        entityType: 'run',
        entityId: runId,
        title: 'Run failed',
        summary: `${run.kind} run ${runId.slice(0, 8)} failed: ${(run.error ?? 'no error recorded').split('\n')[0].slice(0, 200)}`,
        data: { status, runKind: run.kind },
      });
    }
  }

  /**
   * Moves a run out of one of `from` into `to` in a single conditional write. Returns false
   * when another request got there first, so double clicks and two tabs can't both act.
   */
  async claim(runId: string, from: RunStatus[], to: RunStatus) {
    const { count } = await this.prisma.run.updateMany({
      where: { id: runId, status: { in: from } },
      data: { status: to },
    });
    return count === 1;
  }

  /** Like setStatus, but a no-op unless the run is still in one of `onlyFrom` (e.g. not cancelled meanwhile). */
  async setStatusIf(
    runId: string,
    onlyFrom: RunStatus[],
    status: RunStatus,
    extra: Prisma.RunUpdateInput = {},
  ) {
    if (!(await this.claim(runId, onlyFrom, status))) return false;
    await this.setStatus(runId, status, extra);
    return true;
  }

  async isCancelled(runId: string) {
    const run = await this.prisma.run.findUnique({
      where: { id: runId },
      select: { status: true },
    });
    return !run || run.status === 'cancelled';
  }

  async startStep(runId: string, role: StepRole, attempt = 1) {
    const step = await this.prisma.runStep.create({
      data: { runId, role, attempt },
    });
    await this.events.emit(runId, {
      type: 'step',
      stepId: step.id,
      message: `${role} started${attempt > 1 ? ` (attempt ${attempt})` : ''}`,
      data: { role, attempt, status: 'running' },
    });
    return step;
  }

  async finishStep(
    runId: string,
    stepId: string,
    result: {
      ok: boolean;
      summary: string;
      output?: Prisma.InputJsonValue;
      costUsd?: number;
    },
  ) {
    const cost = result.costUsd ?? 0;
    const step = await this.prisma.runStep.update({
      where: { id: stepId },
      data: {
        status: result.ok ? 'succeeded' : 'failed',
        summary: result.summary.slice(0, 4000),
        output: result.output,
        costUsd: cost,
        finishedAt: new Date(),
      },
    });
    if (cost > 0) {
      await this.prisma.run.update({
        where: { id: runId },
        data: { costUsd: { increment: cost } },
      });
    }
    await this.events.emit(runId, {
      type: 'step',
      stepId,
      message: `${step.role} ${result.ok ? 'finished' : 'failed'}: ${result.summary.slice(0, 300)}`,
      data: {
        role: step.role,
        attempt: step.attempt,
        status: step.status,
        costUsd: cost,
      },
    });
    if (step.role === 'verify' && !result.ok) {
      const run = await this.prisma.run.findUnique({
        where: { id: runId },
        select: { repoId: true },
      });
      if (run) {
        void this.alerts.emit({
          trigger: 'verify_failed',
          severity: 'warning',
          repoId: run.repoId,
          entityType: 'run',
          entityId: runId,
          title: 'Verification failed',
          summary: `Verify attempt ${step.attempt} failed: ${result.summary.slice(0, 300)}`,
          data: { attempt: step.attempt, stepId },
        });
      }
    }
    return step;
  }
}
