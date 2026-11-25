import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { tail, execOrThrow } from '../../common/utils/exec';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ActivityService } from '../activity';
import { GithubService } from '../github';
import { IndexingService } from '../indexing';
import { WorkspacesService } from '../workspaces';
import type { CreateProjectDto, UpdateRepoDto } from './repos.dto';

const HEALTH_CHECK_TIMEOUT_MS = 5 * 60 * 1000;
const DEPLOY_TIMEOUT_MS = 10 * 60 * 1000;

@Injectable()
export class ReposService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly github: GithubService,
    private readonly indexing: IndexingService,
    private readonly workspaces: WorkspacesService,
    private readonly activity: ActivityService,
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
  async connect(fullName: string) {
    const remote = await this.github.viewRepo(fullName);
    const repo = await this.prisma.repo.upsert({
      where: { fullName: remote.fullName },
      create: {
        fullName: remote.fullName,
        url: remote.url,
        defaultBranch: remote.defaultBranch,
        language: remote.language,
      },
      update: { url: remote.url, defaultBranch: remote.defaultBranch },
    });
    const run = await this.indexing.start(repo.id);
    return { repo, run };
  }

  /** New project: creates the repo on GitHub, connects it, and starts indexing. */
  async createNewProject(dto: CreateProjectDto) {
    const args = ['repo', 'create', dto.name, '--private'];
    if (dto.description) args.push('-d', dto.description);
    const output = await execOrThrow('gh', args);
    const branch = await this.github.ensureInitialCommit(
      dto.name,
      dto.description,
    );
    const remote = await this.github.viewRepo(dto.name);
    const repo = await this.prisma.repo.upsert({
      where: { fullName: remote.fullName },
      create: {
        fullName: remote.fullName,
        url: remote.url,
        defaultBranch: remote.defaultBranch || branch,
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
          language: repo.language,
        },
      });
      created.push(repo.fullName);
    }
    return { created, total: remote.length };
  }

  async reindex(id: string) {
    await this.get(id);
    return this.indexing.start(id);
  }

  /** Runs the repo's health check (URL or command) and records the result. */
  async checkHealth(id: string) {
    const repo = await this.prisma.repo.findUniqueOrThrow({ where: { id } });
    let ok: boolean;
    let output = '';
    if (repo.healthCheckUrl) {
      try {
        const response = await fetch(repo.healthCheckUrl, {
          signal: AbortSignal.timeout(HEALTH_CHECK_TIMEOUT_MS),
        });
        ok = response.ok;
        output = `HTTP ${response.status}`;
      } catch (error) {
        ok = false;
        output = error instanceof Error ? error.message : String(error);
      }
    } else if (repo.healthCheckCommand) {
      const result = await this.workspaces.runShell(
        this.workspaces.repoPath(repo.fullName),
        repo.healthCheckCommand,
        () => {},
        HEALTH_CHECK_TIMEOUT_MS,
      );
      ok = result.code === 0;
      output = tail((result.stdout + result.stderr).trim(), 500);
    } else {
      throw new ConflictException('No health check configured for this repo');
    }
    return this.prisma.repo.update({
      where: { id: repo.id },
      data: {
        lastHealthAt: new Date(),
        lastHealthStatus: ok ? 'ok' : 'fail',
        lastHealthOutput: output.slice(0, 500),
      },
    });
  }

  /** Runs the configured deploy command in the repo's clone and records the outcome (P8). */
  async deploy(id: string) {
    const repo = await this.prisma.repo.findUniqueOrThrow({ where: { id } });
    const command = repo.deployCommand?.trim();
    if (!command)
      throw new BadRequestException(
        'No deploy command configured for this repo',
      );

    await this.prisma.repo.update({
      where: { id },
      data: { lastDeployAt: new Date(), lastDeployStatus: 'running' },
    });
    const result = await this.workspaces.runShell(
      this.workspaces.repoPath(repo.fullName),
      command,
      () => {},
      DEPLOY_TIMEOUT_MS,
    );
    const output = tail((result.stdout + result.stderr).trim(), 2_000);
    const status = result.code === 0 ? 'ok' : 'failed';
    const updated = await this.prisma.repo.update({
      where: { id },
      data: {
        lastDeployAt: new Date(),
        lastDeployStatus: status,
        lastDeployOutput: output,
      },
    });
    await this.activity.log({
      repoId: id,
      actor: 'user',
      action: 'repo.deployed',
      entityType: 'repo',
      entityId: id,
      summary: `$ ${command.slice(0, 100)} → ${status}`,
      after: { status, output },
    });
    return updated;
  }

  async update(id: string, dto: UpdateRepoDto) {
    await this.get(id);
    return this.prisma.repo.update({ where: { id }, data: dto });
  }
}
