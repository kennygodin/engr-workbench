import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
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
}
