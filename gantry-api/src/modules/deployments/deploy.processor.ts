import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';
import { tail } from '../../common/utils/exec';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  QUEUES,
  type DeployJob,
} from '../../infrastructure/queue/queue.constants';
import { ActivityService } from '../activity';
import { WorkspacesService } from '../workspaces';

const DEPLOY_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * Runs deploy and rollback commands off the HTTP request: the API records a "running"
 * deployment and returns; this finishes it. One at a time, so two deploys never overlap.
 */
@Processor(QUEUES.DEPLOY, { concurrency: 1, maxStalledCount: 0 })
@Injectable()
export class DeployProcessor extends WorkerHost {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly activity: ActivityService,
  ) {
    super();
  }

  async process(job: Job<DeployJob>) {
    const deployment = await this.prisma.deployment.findUniqueOrThrow({
      where: { id: job.data.deploymentId },
      include: { repo: true },
    });
    if (deployment.status !== 'running') return;
    const { repo } = deployment;
    const result = await this.workspaces.runShell(
      this.workspaces.repoPath(repo.fullName),
      deployment.command,
      () => {},
      DEPLOY_TIMEOUT_MS,
      {
        GANTRY_ENV: deployment.environment ?? '',
        GANTRY_SHA: deployment.sha ?? '',
        GANTRY_PREVIOUS_SHA: deployment.previousSha ?? '',
      },
    );
    const output = tail((result.stdout + result.stderr).trim(), 2_000);
    const status = result.code === 0 ? 'ok' : 'failed';
    await this.finish(deployment.id, deployment, status, output);
  }

  /** The worker died mid-deploy: don't leave the deployment "running" forever. */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<DeployJob> | undefined, error: Error) {
    const id = job?.data?.deploymentId;
    if (!id) return;
    const deployment = await this.prisma.deployment.findUnique({
      where: { id },
    });
    if (deployment?.status !== 'running') return;
    await this.finish(
      id,
      deployment,
      'failed',
      `Interrupted: ${error.message}`,
    );
  }

  private async finish(
    id: string,
    deployment: {
      repoId: string;
      kind: string;
      command: string;
      sha: string | null;
      actor: string;
      approvedBy: string | null;
      rollbackOfId: string | null;
    },
    status: 'ok' | 'failed',
    output: string,
  ) {
    await this.prisma.deployment.update({
      where: { id },
      data: { status, output, finishedAt: new Date() },
    });
    const rollback = deployment.kind === 'rollback';
    if (rollback && status === 'ok' && deployment.rollbackOfId) {
      await this.prisma.deployment.update({
        where: { id: deployment.rollbackOfId },
        data: { rolledBackAt: new Date() },
      });
    }
    await this.prisma.repo.update({
      where: { id: deployment.repoId },
      data: {
        lastDeployAt: new Date(),
        lastDeployStatus: rollback && status === 'ok' ? 'rolled_back' : status,
        lastDeployOutput: output,
      },
    });
    await this.activity.log({
      repoId: deployment.repoId,
      actor: deployment.actor,
      action: rollback ? 'repo.rolled_back' : 'repo.deployed',
      entityType: 'deployment',
      entityId: id,
      summary: rollback
        ? `Rolled back ${deployment.sha?.slice(0, 8) ?? 'deployment'} → ${status}`
        : `$ ${deployment.command.slice(0, 100)} → ${status}`,
      after: {
        status,
        output,
        sha: deployment.sha,
        approver: deployment.approvedBy,
        deploymentId: id,
      },
    });
  }
}
