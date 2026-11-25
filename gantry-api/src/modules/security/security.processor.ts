import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  QUEUES,
  type SecurityJob,
} from '../../infrastructure/queue/queue.constants';
import { SecurityService } from './security.service';

/** Runs the read-only static scanner and saves the report's findings. */
@Processor(QUEUES.SECURITY, { concurrency: 1 })
export class SecurityProcessor extends WorkerHost {
  private readonly logger = new Logger(SecurityProcessor.name);

  constructor(private readonly security: SecurityService) {
    super();
  }

  async process(job: Job<SecurityJob>) {
    try {
      await this.security.runScan(job.data.reportId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Security scan ${job.data.reportId} failed: ${message}`,
      );
      // The report keeps its failed status; a person can re-run it from the UI.
    }
  }
}
