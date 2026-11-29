import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { exec, tail } from '../../common/utils/exec';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ActivityService } from '../activity';
import { AlertsService } from '../alerts';
import { RunStateService } from '../events';
import { type Identity, IdentityService } from '../identity';
import { SecurityService } from '../security';
import { WorkspacesService } from '../workspaces';
import { probeHealth } from './health-probe';
import {
  evaluateAutoRollback,
  evaluateRollout,
  evaluateRolloutApprover,
  type RolloutDecision,
} from './rollout-policy';
import type { MergeRunDto, RolloutPolicyDto } from './rollout.dto';

const DEPLOY_TIMEOUT_MS = 10 * 60 * 1000;
/** Automation is never a human requester; four-eyes still needs its approver. */
const AUTO_ACTOR = 'auto';

type RepoWithPolicy = {
  id: string;
  fullName: string;
  workingBranch: string;
  deployCommand: string | null;
  deployEnvironment: string | null;
  rollbackCommand: string | null;
  healthCheckUrl: string | null;
  healthCheckCommand: string | null;
  autoDeployEnabled: boolean;
  autoDeployEnvironment: string | null;
  autoDeployApprovedBy: string | null;
  autoDeployApprovedAt: Date | null;
  rolloutHealthGate: boolean;
  autoRollbackEnabled: boolean;
};

type RunForRollout = {
  id: string;
  status: string;
  prUrl: string | null;
  verifyPassed: boolean | null;
  planApprovedAt: Date | null;
  changeApprovedAt: Date | null;
  requestedBy: string | null;
  prMergedAt: Date | null;
};

/**
 * Turns a recorded PR merge into a governed deploy and turns a failed health
 * check into a governed rollback. Deployments and approvals are written through
 * the P10 `Deployment` history and the P11 security gate, never around them.
 */
@Injectable()
export class RolloutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: IdentityService,
    private readonly security: SecurityService,
    private readonly activity: ActivityService,
    private readonly alerts: AlertsService,
    private readonly workspaces: WorkspacesService,
    private readonly state: RunStateService,
  ) {}

  /** Current policy, whether it can fire, and the exact blockers if it cannot. */
  async getPolicy(repoId: string) {
    const repo = await this.findRepo(repoId);
    const approver = await this.resolveApprover(repo.autoDeployApprovedBy);
    const approval = evaluateRolloutApprover(approver);
    const blockers: string[] = [];
    if (!repo.deployCommand?.trim()) blockers.push('Set a deploy command.');
    if (!approval.allowed)
      blockers.push('Choose a checker or admin as the recorded approver.');
    if (repo.rolloutHealthGate && !this.hasHealthCheck(repo))
      blockers.push('Configure a health check for the health gate.');
    if (repo.autoRollbackEnabled && !repo.rollbackCommand?.trim())
      blockers.push('Set a rollback command for automatic rollback.');
    return {
      repoId,
      enabled: repo.autoDeployEnabled,
      environment: repo.autoDeployEnvironment,
      healthGate: repo.rolloutHealthGate,
      autoRollback: repo.autoRollbackEnabled,
      approvedBy: repo.autoDeployApprovedBy,
      approvedAt: repo.autoDeployApprovedAt,
      approvalValid: approval.allowed,
      gateStatus: await this.security.gate(repoId),
      blockers,
      ready: blockers.length === 0,
    };
  }

  /** Updates the repo's policy and audits who changed it. */
  async configure(repoId: string, dto: RolloutPolicyDto) {
    const repo = await this.findRepo(repoId);
    const enabling = dto.enabled ?? repo.autoDeployEnabled;
    const approverName =
      dto.approvedBy === undefined
        ? repo.autoDeployApprovedBy
        : dto.approvedBy?.trim() || null;
    const healthGate = dto.healthGate ?? repo.rolloutHealthGate;
    const autoRollback = dto.autoRollback ?? repo.autoRollbackEnabled;

    if (enabling) {
      const approver = await this.resolveApprover(approverName);
      const decision = evaluateRolloutApprover(approver);
      if (!decision.allowed) throw new ForbiddenException(decision.message);
      if (!repo.deployCommand?.trim())
        throw new BadRequestException(
          'Set a deploy command before enabling auto rollout.',
        );
      if (healthGate && !this.hasHealthCheck(repo))
        throw new BadRequestException(
          'Set a health check URL or command before enabling the health gate.',
        );
    }
    if (autoRollback && !repo.rollbackCommand?.trim())
      throw new BadRequestException(
        'Set a rollback command before enabling automatic rollback.',
      );

    const data: Prisma.RepoUpdateInput = {};
    if (dto.enabled !== undefined) data.autoDeployEnabled = dto.enabled;
    if (dto.environment !== undefined)
      data.autoDeployEnvironment = dto.environment?.trim() || null;
    if (dto.healthGate !== undefined) data.rolloutHealthGate = dto.healthGate;
    if (dto.autoRollback !== undefined)
      data.autoRollbackEnabled = dto.autoRollback;
    if (dto.approvedBy !== undefined) {
      data.autoDeployApprovedBy = approverName;
      data.autoDeployApprovedAt = approverName ? new Date() : null;
    }
    const updated = await this.prisma.repo.update({
      where: { id: repoId },
      data,
    });
    const actor = await this.identity.resolve(dto.actor);
    await this.activity.log({
      repoId,
      actor: actor.name,
      action: 'rollout.policy_updated',
      entityType: 'repo',
      entityId: repoId,
      summary: `Auto rollout ${enabling ? 'enabled' : 'disabled'}${approverName ? `, approver ${approverName}` : ''}`,
      before: {
        enabled: repo.autoDeployEnabled,
        environment: repo.autoDeployEnvironment,
        healthGate: repo.rolloutHealthGate,
        autoRollback: repo.autoRollbackEnabled,
        approvedBy: repo.autoDeployApprovedBy,
      },
      after: {
        enabled: updated.autoDeployEnabled,
        environment: updated.autoDeployEnvironment,
        healthGate: updated.rolloutHealthGate,
        autoRollback: updated.autoRollbackEnabled,
        approvedBy: updated.autoDeployApprovedBy,
      },
    });
    return this.getPolicy(repoId);
  }

  /**
   * Records the merge of a green run's PR and immediately rolls it out. A person
   * or an external system calls this; the deploy itself is automatic afterwards.
   */
  async mergeAndRollout(runId: string, dto: MergeRunDto = {}) {
    const run = await this.prisma.run.findUnique({
      where: { id: runId },
      include: { repo: true },
    });
    if (!run) throw new NotFoundException('Run not found');
    const repo = run.repo as RepoWithPolicy;
    const health = await probeHealth(repo, this.workspaces);
    const approver = await this.resolveApprover(repo.autoDeployApprovedBy);
    const gate = await this.security.gate(repo.id);
    const decision = evaluateRollout({
      enabled: repo.autoDeployEnabled,
      status: run.status,
      prUrl: run.prUrl,
      mergedAt: run.prMergedAt,
      verifyPassed: run.verifyPassed,
      planApprovedAt: run.planApprovedAt,
      changeApprovedAt: run.changeApprovedAt,
      requestedBy: run.requestedBy,
      approver,
      gateAllowed: gate.allowed,
      command: repo.deployCommand,
      health: {
        required: repo.rolloutHealthGate,
        configured: health.configured,
        ok: health.ok,
      },
    });
    this.assert(decision);

    const actor = await this.identity.resolve(dto.actor);
    await this.prisma.run.update({
      where: { id: runId },
      data: { prMergedAt: new Date(), prMergedBy: actor.name },
    });
    await this.activity.log({
      repoId: repo.id,
      actor: actor.name,
      action: 'run.merged',
      entityType: 'run',
      entityId: runId,
      summary: `Recorded merge of ${run.prUrl ?? runId.slice(0, 8)}`,
      after: { prUrl: run.prUrl, approvedBy: approver?.name ?? null },
    });

    const deployment = await this.deploy(repo, run as RunForRollout, approver!);
    let rollback = null;
    const after = health.configured
      ? await probeHealth(repo, this.workspaces)
      : null;
    if (after && !after.ok) {
      rollback = await this.rollbackIfUnhealthy(repo, after.output);
    }
    return { deployment, health: after, rollback };
  }

  /**
   * Hook for a failed health check (manual or post-rollout). Reverses the latest
   * successful deployment only when the repo opted in and four-eyes is intact.
   */
  async onHealthFailed(repoId: string, output: string) {
    const repo = await this.findRepo(repoId);
    return this.rollbackIfUnhealthy(repo, output);
  }

  private async deploy(
    repo: RepoWithPolicy,
    run: RunForRollout,
    approver: Identity,
  ) {
    const command = repo.deployCommand!.trim();
    const previous = await this.prisma.deployment.findFirst({
      where: { repoId: repo.id, status: 'ok' },
      orderBy: { createdAt: 'desc' },
    });
    const sha = await this.syncToMergedDefault(repo);
    const environment =
      repo.autoDeployEnvironment?.trim() || repo.deployEnvironment;
    const deployment = await this.prisma.deployment.create({
      data: {
        repoId: repo.id,
        runId: run.id,
        kind: 'deploy',
        status: 'running',
        command,
        environment,
        sha,
        previousSha: previous?.sha ?? null,
        actor: AUTO_ACTOR,
        approvedBy: approver.name,
        override: false,
        reason: `Auto rollout after merged PR ${run.prUrl ?? ''}`.trim(),
      },
    });
    // The pipeline may already have deployed this run's branch before the PR.
    const attempts = await this.prisma.runStep.count({
      where: { runId: run.id, role: 'deploy' },
    });
    const step = await this.state.startStep(run.id, 'deploy', attempts + 1);
    const result = await this.workspaces.runShell(
      this.workspaces.repoPath(repo.fullName),
      command,
      () => {},
      DEPLOY_TIMEOUT_MS,
      this.deployEnv(environment, sha, previous?.sha),
    );
    const output = tail((result.stdout + result.stderr).trim(), 2_000);
    const status = result.code === 0 ? 'ok' : 'failed';
    const finishedAt = new Date();
    await this.prisma.deployment.update({
      where: { id: deployment.id },
      data: { status, output, finishedAt },
    });
    await this.prisma.repo.update({
      where: { id: repo.id },
      data: {
        lastDeployAt: new Date(),
        lastDeployStatus: status,
        lastDeployOutput: output,
      },
    });
    await this.state.finishStep(run.id, step.id, {
      ok: result.code === 0,
      summary: `$ ${command.slice(0, 100)} → ${status}`,
    });
    await this.activity.log({
      repoId: repo.id,
      actor: AUTO_ACTOR,
      action: 'repo.auto_deployed',
      entityType: 'deployment',
      entityId: deployment.id,
      summary: `Auto rollout ${status} by ${approver.name} after PR merge`,
      after: { status, output, sha, approver: approver.name },
    });
    return { ...deployment, status, output, finishedAt };
  }

  private async rollbackIfUnhealthy(repo: RepoWithPolicy, output: string) {
    if (!repo.autoRollbackEnabled) return null;
    const target = await this.prisma.deployment.findFirst({
      where: {
        repoId: repo.id,
        kind: 'deploy',
        status: 'ok',
        rolledBackAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
    const approver = await this.resolveApprover(repo.autoDeployApprovedBy);
    const gate = await this.security.gate(repo.id);
    const decision = evaluateAutoRollback({
      enabled: repo.autoRollbackEnabled,
      health: { configured: this.hasHealthCheck(repo), ok: false },
      target: target
        ? {
            kind: target.kind,
            status: target.status,
            rolledBack: Boolean(target.rolledBackAt),
            actor: target.actor,
          }
        : null,
      command: repo.rollbackCommand,
      approver,
      gateAllowed: gate.allowed,
    });
    if (!decision.allowed) {
      await this.activity.log({
        repoId: repo.id,
        actor: AUTO_ACTOR,
        action: 'rollout.rollback_skipped',
        entityType: 'repo',
        entityId: repo.id,
        summary: `Automatic rollback skipped: ${decision.message}`,
        after: { healthOutput: output.slice(0, 300), reason: decision.code },
      });
      return null;
    }

    const command = repo.rollbackCommand!.trim();
    const currentSha = await this.syncToMergedDefault(repo);
    const environment =
      repo.autoDeployEnvironment?.trim() || repo.deployEnvironment;
    const deployment = await this.prisma.deployment.create({
      data: {
        repoId: repo.id,
        runId: target!.runId,
        kind: 'rollback',
        status: 'running',
        command,
        environment,
        sha: target!.sha,
        previousSha: currentSha,
        actor: AUTO_ACTOR,
        approvedBy: approver!.name,
        override: false,
        reason: `Automatic rollback: health check failed (${output.slice(0, 120)})`,
      },
    });
    const result = await this.workspaces.runShell(
      this.workspaces.repoPath(repo.fullName),
      command,
      () => {},
      DEPLOY_TIMEOUT_MS,
      this.deployEnv(environment, target!.sha, currentSha),
    );
    const rolledBackOutput = tail(
      (result.stdout + result.stderr).trim(),
      2_000,
    );
    const status = result.code === 0 ? 'ok' : 'failed';
    const finishedAt = new Date();
    await this.prisma.deployment.update({
      where: { id: deployment.id },
      data: { status, output: rolledBackOutput, finishedAt },
    });
    if (status === 'ok') {
      await this.prisma.deployment.update({
        where: { id: target!.id },
        data: { rolledBackAt: new Date() },
      });
    }
    await this.prisma.repo.update({
      where: { id: repo.id },
      data: {
        lastDeployAt: new Date(),
        lastDeployStatus: status === 'ok' ? 'rolled_back' : 'failed',
        lastDeployOutput: rolledBackOutput,
      },
    });
    await this.activity.log({
      repoId: repo.id,
      actor: AUTO_ACTOR,
      action: 'repo.auto_rolled_back',
      entityType: 'deployment',
      entityId: deployment.id,
      summary: `Automatic rollback ${status} approved by ${approver!.name}`,
      after: { status, output: rolledBackOutput, approver: approver!.name },
    });
    void this.alerts.emit({
      trigger: 'health_down',
      severity: 'critical',
      repoId: repo.id,
      entityType: 'deployment',
      entityId: deployment.id,
      title:
        status === 'ok'
          ? 'Automatic rollback completed'
          : 'Automatic rollback failed',
      summary: `${repo.fullName}: health check failed (${output.slice(0, 200)})`,
      data: { status, healthOutput: output.slice(0, 500) },
    });
    return { ...deployment, status, output: rolledBackOutput, finishedAt };
  }

  private assert(decision: RolloutDecision) {
    if (decision.allowed) return;
    if (
      decision.code === 'gate_blocked' ||
      decision.code === 'no_approver' ||
      decision.code === 'approver_invalid'
    ) {
      throw new ForbiddenException(decision.message);
    }
    throw new ConflictException(decision.message);
  }

  private hasHealthCheck(repo: RepoWithPolicy) {
    return Boolean(
      repo.healthCheckUrl?.trim() || repo.healthCheckCommand?.trim(),
    );
  }

  private async resolveApprover(
    value: string | null,
  ): Promise<Identity | null> {
    if (!value?.trim()) return null;
    return this.identity.resolve(value);
  }

  private async findRepo(repoId: string): Promise<RepoWithPolicy> {
    const repo = await this.prisma.repo.findUnique({ where: { id: repoId } });
    if (!repo) throw new NotFoundException('Repo not found');
    return repo as RepoWithPolicy;
  }

  private deployEnv(
    environment: string | null,
    sha: string | null,
    previousSha?: string | null,
  ): NodeJS.ProcessEnv {
    return {
      GANTRY_ENV: environment ?? '',
      GANTRY_SHA: sha ?? '',
      GANTRY_PREVIOUS_SHA: previousSha ?? '',
    };
  }

  private async currentSha(fullName: string): Promise<string | null> {
    const result = await exec('git', [
      '-C',
      this.workspaces.repoPath(fullName),
      'rev-parse',
      'HEAD',
    ]);
    return result.code === 0
      ? result.stdout.trim().split('\n').pop() || null
      : null;
  }

  /** A recorded merge deploys the merged default branch, not a stale local clone. */
  private async syncToMergedDefault(repo: RepoWithPolicy) {
    const remote = await exec('git', [
      '-C',
      this.workspaces.repoPath(repo.fullName),
      'remote',
      'get-url',
      'origin',
    ]);
    if (remote.code !== 0) return this.currentSha(repo.fullName);
    const { sha } = await this.workspaces.syncClone(repo);
    return sha || this.currentSha(repo.fullName);
  }
}
