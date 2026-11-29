import { InjectQueue } from '@nestjs/bullmq';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { existsSync } from 'node:fs';
import { Queue } from 'bullmq';
import type { Prisma } from '../../generated/prisma/client';
import {
  PrismaService,
  TX_OPTIONS,
} from '../../infrastructure/prisma/prisma.service';
import { readTestCases, syncIndexedTestCases } from './test-cases';
import {
  QUEUES,
  type RunJob,
} from '../../infrastructure/queue/queue.constants';

@Injectable()
export class IndexingService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUES.INDEX) private readonly queue: Queue<RunJob>,
  ) {}

  /** Starts an index run for a repo. The worker clones, reads and maps it into modules. */
  async start(repoId: string) {
    const run = await this.prisma.run.create({
      data: { repoId, kind: 'index', prompt: 'Index repository' },
    });
    await this.prisma.repo.update({
      where: { id: repoId },
      data: { status: 'pending', error: null },
    });
    await this.queue.add('index', { runId: run.id }, { jobId: run.id });
    return run;
  }

  /** Starts a scoped rebuild of one module or feature (P6). */
  async startRebuild(input: {
    repoId: string;
    moduleId: string;
    moduleName: string;
    featureId?: string;
    featureName?: string;
    actor?: string;
  }) {
    const scope = {
      moduleId: input.moduleId,
      featureId: input.featureId,
      actor: input.actor,
    } as Prisma.InputJsonValue;
    const run = await this.prisma.run.create({
      data: {
        repoId: input.repoId,
        moduleId: input.moduleId,
        kind: 'rebuild',
        prompt: `Rebuild ${input.featureName ?? input.moduleName}`,
        scope,
      },
    });
    await this.queue.add('index', { runId: run.id }, { jobId: run.id });
    return run;
  }

  /**
   * Reads a module's test files from the repo's clone and records their cases. Free and
   * instant (no model), so modules indexed before this existed can be filled without a re-index.
   */
  async scanTestCases(moduleId: string) {
    const module = await this.prisma.module.findUnique({
      where: { id: moduleId },
      include: { repo: true },
    });
    if (!module || module.isDeleted)
      throw new NotFoundException('Module not found');
    const root = module.repo.localPath;
    if (!root || !existsSync(root))
      throw new ConflictException(
        'Index the repo first: there is no clone to read',
      );
    const cases = await readTestCases(root, module.testFiles);
    return this.prisma.$transaction(
      (tx) => syncIndexedTestCases(tx, module.id, cases),
      TX_OPTIONS,
    );
  }
}
