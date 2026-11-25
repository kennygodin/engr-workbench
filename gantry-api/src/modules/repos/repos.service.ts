import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { GithubService } from '../github';
import { IndexingService } from '../indexing';
import type { UpdateRepoDto } from './repos.dto';

@Injectable()
export class ReposService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly github: GithubService,
    private readonly indexing: IndexingService,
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

  async reindex(id: string) {
    await this.get(id);
    return this.indexing.start(id);
  }

  async update(id: string, dto: UpdateRepoDto) {
    await this.get(id);
    return this.prisma.repo.update({ where: { id }, data: dto });
  }
}
