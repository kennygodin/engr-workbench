import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  QUEUES,
  type TestSuiteJob,
} from '../../infrastructure/queue/queue.constants';
import { TestsService } from './tests.service';

/** Runs a full suite in the repo's clone and stores parsed metrics. */
@Processor(QUEUES.TESTS, { concurrency: 1 })
export class TestsProcessor extends WorkerHost {
  private readonly logger = new Logger(TestsProcessor.name);

  constructor(private readonly tests: TestsService) {
    super();
  }

  async process(job: Job<TestSuiteJob>) {
    try {
      await this.tests.runSuite(job.data.runId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Test suite ${job.data.runId} failed: ${message}`);
      // The run keeps its error status; a person can re-run it from the UI.
    }
  }
}
