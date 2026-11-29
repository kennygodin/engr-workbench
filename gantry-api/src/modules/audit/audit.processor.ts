import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  QUEUES,
  type AuditJob,
} from '../../infrastructure/queue/queue.constants';
import { AuditService } from './audit.service';

/** Runs the read-only audit engine and saves the scorecard. */
@Processor(QUEUES.AUDIT, { concurrency: 1 })
export class AuditProcessor extends WorkerHost {
  private readonly logger = new Logger(AuditProcessor.name);

  constructor(private readonly audit: AuditService) {
    super();
  }

  async process(job: Job<AuditJob>) {
    try {
      await this.audit.runReport(job.data.reportId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Audit ${job.data.reportId} failed: ${message}`);
      await this.audit.markFailed(job.data.reportId, message);
    }
  }
}
