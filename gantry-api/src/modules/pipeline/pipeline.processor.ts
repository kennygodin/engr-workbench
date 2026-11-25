import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import {
  PIPELINE_JOBS,
  QUEUES,
  type RunJob,
} from '../../infrastructure/queue/queue.constants';
import { PipelineService } from './pipeline.service';

@Processor(QUEUES.PIPELINE, { concurrency: 2, lockDuration: 60_000 })
export class PipelineProcessor extends WorkerHost {
  constructor(private readonly pipeline: PipelineService) {
    super();
  }

  async process(job: Job<RunJob>) {
    switch (job.name) {
      case PIPELINE_JOBS.PLAN:
        return this.pipeline.plan(job.data.runId);
      case PIPELINE_JOBS.EXECUTE:
        return this.pipeline.execute(job.data.runId);
      case PIPELINE_JOBS.OPEN_PR:
        return this.pipeline.openPr(job.data.runId);
      default:
        throw new Error(`Unknown pipeline job ${job.name}`);
    }
  }
}
