import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import {
  QUEUES,
  type DeployJob,
} from '../../infrastructure/queue/queue.constants';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { exec, execOrThrow } from '../../common/utils/exec';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ActivityService } from '../activity';
import { AlertsService } from '../alerts';
import { evaluateRollback } from '../deployments/deployment-policy';
import { GithubService } from '../github';
import { evaluateApproval, IdentityService } from '../identity';
import { IndexingService } from '../indexing';
import { probeHealth, RolloutService } from '../rollout';
import { getTemplate, type ScaffoldTemplate } from '../scaffold';
import { SecurityService } from '../security';
import { WorkspacesService } from '../workspaces';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, resolve } from 'node:path';
import type {
  AddLocalRepoDto,
  CreateProjectDto,
  DeployDto,
  UpdateRepoDto,
} from './repos.dto';
import { ghCreateHint, ghFailureReason } from './github-errors';
import { deleteBlocker } from './repo-delete-policy';

@Injectable()
export class ReposService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly github: GithubService,
    private readonly indexing: IndexingService,
    private readonly workspaces: WorkspacesService,
    private readonly activity: ActivityService,
    private readonly identity: IdentityService,
    private readonly alerts: AlertsService,
    private readonly security: SecurityService,
    private readonly rollout: RolloutService,
    @InjectQueue(QUEUES.DEPLOY) private readonly deployQueue: Queue<DeployJob>,
  ) {}

  list() {
    return this.prisma.repo.findMany({
      orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { modules: true, runs: true } } },
    });
  }

  async get(id: string) {
    const repo = await this.prisma.repo.findUnique({
      where: { id },
      include: {
        _count: { select: { modules: true } },
        runs: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });
    if (!repo) throw new NotFoundException('Repo not found');
    return repo;
  }

  /** Connects a GitHub repo (or re-indexes it if already connected). */
  async connect(fullName: string, branch?: string) {
    const remote = await this.github.viewRepo(fullName);
    if (branch && branch !== remote.defaultBranch) {
      const branches = await this.github.listBranches(
        remote.fullName,
        remote.defaultBranch,
      );
      if (!branches.includes(branch))
        throw new BadRequestException(
          `Branch "${branch}" doesn't exist on ${remote.fullName}`,
        );
    }
    // A re-connect refreshes GitHub's default but keeps the branch already chosen.
    const repo = await this.prisma.repo.upsert({
      where: { fullName: remote.fullName },
      create: {
        fullName: remote.fullName,
        url: remote.url,
        defaultBranch: remote.defaultBranch,
        workingBranch: branch ?? remote.defaultBranch,
        language: remote.language,
      },
      update: {
        url: remote.url,
        defaultBranch: remote.defaultBranch,
        ...(branch ? { workingBranch: branch } : {}),
      },
    });
    const run = await this.indexing.start(repo.id);
    return { repo, run };
  }

  /** Reads a local folder's branches and GitHub link, for the add-local dialog. */
  async inspectLocal(path: string) {
    const full = path?.trim().replace(/^~(?=\/|$)/, homedir());
    if (!full || !isAbsolute(full))
      throw new BadRequestException('Enter an absolute folder path');
    try {
      return await this.workspaces.inspectLocal(resolve(full));
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  /**
   * Adds a repo from a folder on this machine. Gantry makes its own clone from it, so
   * agents never touch the user's checkout. With a GitHub origin the repo behaves like a
   * connected one (and attaches to the existing row if already connected); without one
   * it is local-only: work ends on a gantry/* branch pushed back to the folder.
   */
  async addLocal(dto: AddLocalRepoDto) {
    const info = await this.inspectLocal(dto.path);
    const branch = dto.branch ?? info.currentBranch ?? info.branches[0];
    if (!branch || !info.branches.includes(branch))
      throw new BadRequestException(
        `Branch "${branch ?? ''}" doesn't exist in ${info.root}`,
      );

    let remote: Awaited<ReturnType<GithubService['viewRepo']>> | null = null;
    if (info.githubFullName) {
      remote = await this.github
        .viewRepo(info.githubFullName)
        .catch(() => null);
    }

    let repo;
    if (remote) {
      repo = await this.prisma.repo.upsert({
        where: { fullName: remote.fullName },
        create: {
          fullName: remote.fullName,
          url: remote.url,
          defaultBranch: remote.defaultBranch,
          workingBranch: branch,
          language: remote.language,
          sourcePath: info.root,
        },
        update: {
          url: remote.url,
          defaultBranch: remote.defaultBranch,
          sourcePath: info.root,
          ...(dto.branch ? { workingBranch: dto.branch } : {}),
        },
      });
    } else {
      const base = `local/${basename(info.root).replace(/[^\w.-]/g, '-')}`;
      let fullName = base;
      for (let n = 2; ; n++) {
        const taken = await this.prisma.repo.findUnique({
          where: { fullName },
        });
        if (!taken || taken.sourcePath === info.root) break;
        fullName = `${base}-${n}`;
      }
      repo = await this.prisma.repo.upsert({
        where: { fullName },
        create: {
          fullName,
          url: `file://${info.root}`,
          defaultBranch: branch,
          workingBranch: branch,
          sourcePath: info.root,
          localOnly: true,
        },
        update: dto.branch ? { workingBranch: dto.branch } : {},
      });
    }
    const run = await this.indexing.start(repo.id);
    return { repo, run };
  }

  /**
   * New project. Without a `type` it creates an empty GitHub repo and indexes it. With a
   * `type` it creates the repo (GitHub, or a local folder), fills in the run config from the
   * template, and opens a scaffold run that waits for plan approval like any other change.
   */
  async createNewProject(dto: CreateProjectDto) {
    if (dto.type) return this.createScaffoldProject(dto, dto.type);
    if (dto.local)
      throw new BadRequestException(
        'Choose a project type for a local project',
      );
    const args = [
      'repo',
      'create',
      dto.name,
      dto.visibility === 'public' ? '--public' : '--private',
    ];
    if (dto.description) args.push('-d', dto.description);
    const output = await this.createGithubRepo(dto.name, args);
    const fullName = await this.resolveCreatedName(dto.name);
    const branch = await this.github.ensureInitialCommit(
      fullName,
      dto.description,
    );
    const remote = await this.github.viewRepo(fullName);
    const repo = await this.prisma.repo.upsert({
      where: { fullName: remote.fullName },
      create: {
        fullName: remote.fullName,
        url: remote.url,
        defaultBranch: remote.defaultBranch || branch,
        workingBranch: remote.defaultBranch || branch,
        language: remote.language,
      },
      update: {
        url: remote.url,
        defaultBranch: remote.defaultBranch || branch,
      },
    });
    const run = await this.indexing.start(repo.id);
    return { repo, run, created: output.trim() };
  }

  /** Runs `gh repo create`; a refusal from GitHub is a 400 with GitHub's reason, not a bare 500. */
  private async createGithubRepo(name: string, args: string[]) {
    try {
      return await execOrThrow('gh', args, { timeoutMs: 60_000 });
    } catch (error) {
      const reason = ghFailureReason(error);
      throw new BadRequestException(
        `GitHub could not create "${name}": ${reason}.${ghCreateHint(name, reason)}`,
      );
    }
  }

  /** `gh repo create name` puts the repo under the signed-in account; find out which. */
  private async resolveCreatedName(name: string) {
    if (name.includes('/')) return name;
    const login = (
      await execOrThrow('gh', ['api', 'user', '--jq', '.login'])
    ).trim();
    return `${login}/${name}`;
  }

  private async createScaffoldProject(
    dto: CreateProjectDto,
    type: 'frontend' | 'backend',
  ) {
    const template = getTemplate(type, dto.name, dto.description);
    const common = {
      language: template.language,
      frameworks: template.frameworks,
      installCommand: template.installCommand,
      buildCommand: template.buildCommand,
      testCommand: template.testCommand,
      // Nothing to index yet: the scaffold PR adds the first code. Re-index after it merges.
      status: 'ready' as const,
    };
    let repo;
    if (dto.local) {
      const folder = await this.createLocalFolder(dto);
      repo = await this.prisma.repo.create({
        data: {
          ...common,
          fullName: await this.freeLocalName(dto.name),
          url: `file://${folder}`,
          defaultBranch: 'main',
          workingBranch: 'main',
          sourcePath: folder,
          localOnly: true,
        },
      });
    } else {
      const args = [
        'repo',
        'create',
        dto.name,
        dto.visibility === 'public' ? '--public' : '--private',
      ];
      if (dto.description) args.push('-d', dto.description);
      await this.createGithubRepo(dto.name, args);
      const fullName = await this.resolveCreatedName(dto.name);
      const branch = await this.github.ensureInitialCommit(
        fullName,
        dto.description,
      );
      const remote = await this.github.viewRepo(fullName);
      repo = await this.prisma.repo.create({
        data: {
          ...common,
          fullName: remote.fullName,
          url: remote.url,
          defaultBranch: remote.defaultBranch || branch,
          workingBranch: remote.defaultBranch || branch,
        },
      });
    }
    const run = await this.prisma.run.create({
      data: {
        repoId: repo.id,
        kind: 'change',
        prompt: `Scaffold a new ${type} project`,
        scope: { scaffold: type },
        plan: scaffoldPlan(template),
        status: 'awaiting_plan_approval',
        requestedBy: 'user',
      },
    });
    await this.activity.log({
      repoId: repo.id,
      actor: 'user',
      action: 'project.created',
      entityType: 'repo',
      entityId: repo.id,
      summary: `Created ${repo.fullName} from the ${type} template`,
    });
    return { repo, run };
  }

  /** A new folder under the data dir with one commit, so Gantry can clone from it. */
  private async createLocalFolder(dto: CreateProjectDto) {
    const folderName = basename(dto.name).replace(/[^\w.-]/g, '-');
    const folder = resolve(this.workspaces.projectsDir, folderName);
    if (await exists(folder))
      throw new ConflictException(`${folder} already exists`);
    await mkdir(folder, { recursive: true });
    await execOrThrow('git', ['init', '-q', '-b', 'main'], { cwd: folder });
    await writeFile(
      join(folder, 'README.md'),
      `# ${folderName}\n\n${dto.description ? `${dto.description}\n\n` : ''}Created with Gantry.\n`,
    );
    await execOrThrow('git', ['add', '-A'], { cwd: folder });
    await execOrThrow(
      'git',
      [
        '-c',
        'user.name=Gantry',
        '-c',
        'user.email=gantry@localhost',
        'commit',
        '-q',
        '-m',
        'Initialize repository',
      ],
      { cwd: folder },
    );
    return folder;
  }

  private async freeLocalName(name: string) {
    const base = `local/${basename(name).replace(/[^\w.-]/g, '-')}`;
    let fullName = base;
    for (
      let n = 2;
      await this.prisma.repo.findUnique({ where: { fullName } });
      n++
    )
      fullName = `${base}-${n}`;
    return fullName;
  }

  /** Bulk import: connects every repo from `gh repo list` that isn't in Gantry yet. */
  async importAll() {
    const remote = await this.github.listRepos();
    const existing = await this.prisma.repo.findMany({
      select: { fullName: true },
    });
    const known = new Set(existing.map((repo) => repo.fullName));
    const created: string[] = [];
    for (const repo of remote) {
      if (known.has(repo.fullName)) continue;
      await this.prisma.repo.create({
        data: {
          fullName: repo.fullName,
          url: repo.url,
          defaultBranch: repo.defaultBranch,
          workingBranch: repo.defaultBranch,
          language: repo.language,
        },
      });
      created.push(repo.fullName);
    }
    return { created, total: remote.length };
  }

  /**
   * Deletes a repo and everything that belongs to it: the database rows (modules, runs, steps,
   * requirements, test cases, alerts, deployments, ...) cascade from the repo row, then its
   * clone, the run worktrees and a local project Gantry created are removed from disk. The
   * GitHub repository, open PRs and a folder the user added are never touched.
   */
  async remove(id: string) {
    const repo = await this.prisma.repo.findUnique({
      where: { id },
      include: {
        runs: { select: { id: true, status: true, previewPid: true } },
      },
    });
    if (!repo) throw new NotFoundException('Repo not found');
    const blocker = deleteBlocker(repo.runs);
    if (blocker) throw new ConflictException(blocker);
    // A preview server left running would keep serving a deleted worktree.
    for (const run of repo.runs) {
      if (!run.previewPid) continue;
      try {
        process.kill(run.previewPid, 'SIGTERM');
      } catch {
        // already gone
      }
    }
    await this.prisma.repo.delete({ where: { id } });
    const removedPaths = await this.workspaces.removeRepoFiles(
      repo,
      repo.runs.map((run) => run.id),
    );
    return {
      deleted: repo.fullName,
      runs: repo.runs.length,
      removedPaths,
      githubRepoKept: !repo.localOnly,
    };
  }

  async reindex(id: string) {
    await this.get(id);
    return this.indexing.start(id);
  }

  /** Runs the repo's health check (URL or command) and records the result. */
  async checkHealth(id: string) {
    const repo = await this.prisma.repo.findUniqueOrThrow({ where: { id } });
    const probe = await probeHealth(repo, this.workspaces);
    if (!probe.configured)
      throw new ConflictException('No health check configured for this repo');
    const { ok, output } = probe;
    const updated = await this.prisma.repo.update({
      where: { id: repo.id },
      data: {
        lastHealthAt: new Date(),
        lastHealthStatus: ok ? 'ok' : 'fail',
        lastHealthOutput: output.slice(0, 500),
      },
    });
    if (!ok && repo.lastHealthStatus !== 'fail') {
      void this.alerts.emit({
        trigger: 'health_down',
        severity: 'critical',
        repoId: repo.id,
        entityType: 'repo',
        entityId: repo.id,
        title: 'Health check failed',
        summary: `${repo.fullName} health check failed: ${output.slice(0, 300)}`,
        data: { output: output.slice(0, 500) },
      });
    }
    if (!ok) await this.rollout.onHealthFailed(repo.id, output);
    return updated;
  }

  /** Runs the configured deploy command in the repo's clone and records a deployment (P8/P10). */
  async deploy(id: string, dto: DeployDto = {}) {
    const repo = await this.prisma.repo.findUniqueOrThrow({ where: { id } });
    const command = repo.deployCommand?.trim();
    if (!command)
      throw new BadRequestException(
        'No deploy command configured for this repo',
      );
    await this.security.assertDeployAllowed(id);

    const actor = await this.identity.resolve(dto.actor);
    const previous = await this.prisma.deployment.findFirst({
      where: { repoId: id, status: 'ok' },
      orderBy: { createdAt: 'desc' },
    });
    await this.assertNoDeployRunning(id);
    const sha = await this.currentSha(repo.fullName);
    const deployment = await this.prisma.deployment.create({
      data: {
        repoId: id,
        kind: 'deploy',
        status: 'running',
        command,
        environment: repo.deployEnvironment,
        sha,
        previousSha: previous?.sha ?? null,
        actor: actor.name,
      },
    });

    const updated = await this.prisma.repo.update({
      where: { id },
      data: { lastDeployAt: new Date(), lastDeployStatus: 'running' },
    });
    await this.deployQueue.add(
      'deploy',
      { deploymentId: deployment.id },
      { jobId: deployment.id },
    );
    return updated;
  }

  /** Deployment history, newest first (P10). */
  listDeployments(id: string, limit = 20) {
    return this.prisma.deployment.findMany({
      where: { repoId: id },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  /**
   * Reverses a successful deployment with the configured rollback command (P10).
   * The approver must be different from the deployer unless an override is recorded.
   */
  async rollback(id: string, deploymentId: string, dto: DeployDto = {}) {
    const repo = await this.prisma.repo.findUniqueOrThrow({ where: { id } });
    const command = repo.rollbackCommand?.trim() ?? '';
    const target = await this.prisma.deployment.findFirst({
      where: { id: deploymentId, repoId: id },
    });
    const rollbackGuard = evaluateRollback({
      kind: target?.kind,
      status: target?.status,
      rolledBack: Boolean(target?.rolledBackAt),
      command,
    });
    if (!rollbackGuard.allowed)
      throw new BadRequestException(rollbackGuard.message);
    await this.security.assertDeployAllowed(id);

    const actor = await this.identity.resolve(dto.actor);
    const approver = await this.identity.resolve(dto.approvedBy ?? dto.actor);
    const approval = evaluateApproval({
      requester: target!.actor,
      approver: approver.name,
      approverRole: approver.role,
      override: dto.override,
      reason: dto.reason,
    });
    if (!approval.allowed) throw new ForbiddenException(approval.message);
    if (approval.overrideApplied) {
      await this.activity.log({
        repoId: id,
        actor: approver.name,
        action: 'approval.override',
        entityType: 'deployment',
        entityId: deploymentId,
        summary: `Four-eyes override by ${approver.name}: ${dto.reason?.trim()}`,
        before: { deployer: target!.actor, approver: approver.name },
        after: { override: true, reason: dto.reason?.trim() },
      });
    }

    await this.assertNoDeployRunning(id);
    const currentSha = await this.currentSha(repo.fullName);
    const deployment = await this.prisma.deployment.create({
      data: {
        repoId: id,
        kind: 'rollback',
        status: 'running',
        command,
        environment: repo.deployEnvironment,
        sha: target!.sha,
        previousSha: currentSha,
        rollbackOfId: target!.id,
        actor: actor.name,
        approvedBy: approver.name,
        override: approval.overrideApplied,
        reason: dto.reason?.trim() || null,
      },
    });
    const updated = await this.prisma.repo.update({
      where: { id },
      data: { lastDeployAt: new Date(), lastDeployStatus: 'running' },
    });
    await this.deployQueue.add(
      'rollback',
      { deploymentId: deployment.id },
      { jobId: deployment.id },
    );
    return updated;
  }

  private async assertNoDeployRunning(repoId: string) {
    const running = await this.prisma.deployment.findFirst({
      where: { repoId, status: 'running' },
    });
    if (running) throw new ConflictException('A deployment is already running');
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

  /** Branches on GitHub, default first, plus which one Gantry works on. */
  async branches(id: string) {
    const repo = await this.get(id);
    const branches = await this.branchNames(repo);
    return {
      defaultBranch: repo.defaultBranch,
      workingBranch: repo.workingBranch,
      branches,
    };
  }

  /** Local-only repos list the folder's branches; the rest ask GitHub. */
  private async branchNames(repo: {
    fullName: string;
    defaultBranch: string;
    localOnly: boolean;
    sourcePath: string | null;
  }) {
    if (repo.localOnly && repo.sourcePath)
      return (await this.workspaces.inspectLocal(repo.sourcePath)).branches;
    return this.github.listBranches(repo.fullName, repo.defaultBranch);
  }

  async update(id: string, dto: UpdateRepoDto) {
    const repo = await this.get(id);
    const { workingBranch, ...config } = dto;
    const switching = workingBranch && workingBranch !== repo.workingBranch;
    if (switching) {
      const branches = await this.branchNames(repo);
      if (!branches.includes(workingBranch))
        throw new BadRequestException(
          `Branch "${workingBranch}" doesn't exist on ${repo.fullName}`,
        );
    }
    const updated = await this.prisma.repo.update({
      where: { id },
      data: { ...config, ...(switching ? { workingBranch } : {}) },
    });
    // The catalog describes the working branch, so a switch re-indexes in place.
    if (switching) await this.indexing.start(id);
    return updated;
  }
}

async function exists(path: string) {
  const { access } = await import('node:fs/promises');
  return access(path).then(
    () => true,
    () => false,
  );
}

/** Plan shown for approval: lists the template files, since nothing is generated. */
function scaffoldPlan(template: ScaffoldTemplate) {
  const files = Object.keys(template.files).sort();
  return {
    summary: `Add the ${template.label} starter: fixed template files with install, build and test commands, verified before review.`,
    steps: [
      {
        title: 'Write the template files',
        detail:
          'Copies the fixed starter files into a gantry/* branch. No model writes them.',
        files,
      },
      {
        title: 'Verify',
        detail: `Runs \`${template.installCommand}\`, then \`${template.buildCommand}\` or \`${template.testCommand}\`.`,
        files: [],
      },
    ],
    filesToTouch: files,
    acceptanceCriteria: [
      'The starter installs without errors',
      'The build and the example test pass',
      'Nothing is merged until a person approves the change',
    ],
    risks: [],
  };
}
