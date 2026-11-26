import { InjectQueue } from '@nestjs/bullmq';
import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { Queue } from 'bullmq';
import { gantryConfig } from '../../config';
import { QUEUES } from '../../infrastructure/queue/queue.constants';

/** Worker-only, opt-in scheduler for the connected repo list (P14). */
@Injectable()
export class RepoSyncScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RepoSyncScheduler.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    @InjectQueue(QUEUES.REPO_SYNC)
    private readonly queue: Queue,
    @Inject(gantryConfig.KEY)
    private readonly config: ConfigType<typeof gantryConfig>,
  ) {}

  onModuleInit() {
    const minutes = this.config.repoSyncIntervalMinutes;
    if (!minutes) {
      this.logger.log('Scheduled repo sync disabled');
      return;
    }
    // A fixed job id collapses ticks that arrive while a sync is still queued.
    this.timer = setInterval(() => {
      void this.queue
        .add('sync', {}, { jobId: 'repo-sync' })
        .catch((error: unknown) => {
          const message =
            error instanceof Error ? error.message : String(error);
          this.logger.error(`Repo sync scheduler tick failed: ${message}`);
        });
    }, minutes * 60_000);
    this.timer.unref?.();
    this.logger.log(`Repo sync scheduled every ${minutes} minute(s)`);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
