import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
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
}
