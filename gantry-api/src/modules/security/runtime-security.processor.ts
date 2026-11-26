import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  QUEUES,
  type RuntimeSecurityJob,
} from '../../infrastructure/queue/queue.constants';
import { SecurityService } from './security.service';

/** Fetches a live URL and saves deterministic findings for a runtime report. */
@Processor(QUEUES.RUNTIME_SECURITY, { concurrency: 1 })
export class RuntimeSecurityProcessor extends WorkerHost {
  private readonly logger = new Logger(RuntimeSecurityProcessor.name);

  constructor(private readonly security: SecurityService) {
    super();
  }

  async process(job: Job<RuntimeSecurityJob>) {
    try {
      await this.security.runRuntimeCheck(job.data.reportId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Runtime security check ${job.data.reportId} failed: ${message}`,
      );
      // The report keeps its failed status; a person can re-run it from the UI.
    }
  }
}
