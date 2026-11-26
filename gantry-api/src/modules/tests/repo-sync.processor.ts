import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { ReposService } from '../repos/repos.service';

/** Re-syncs the connected repo list from GitHub so new repos appear in Gantry. */
@Processor(QUEUES.REPO_SYNC, { concurrency: 1 })
export class RepoSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(RepoSyncProcessor.name);

  constructor(private readonly repos: ReposService) {
    super();
  }

  async process(_job: Job) {
    try {
      const result = await this.repos.importAll();
      this.logger.log(
        `Repo sync complete: ${result.created.length} new, ${result.total} remote`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Repo sync failed: ${message}`);
    }
  }
}
