import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import {
  PIPELINE_JOBS,
  QUEUES,
  type RunJob,
} from '../../infrastructure/queue/queue.constants';
import { PipelineService } from './pipeline.service';

/** OpenCode pays a process startup per step, so keep the pipeline single-lane with it. */
const pipelineConcurrency = process.env.AGENT_DRIVER === 'claude' ? 2 : 1;

@Processor(QUEUES.PIPELINE, {
  concurrency: pipelineConcurrency,
  lockDuration: 60_000,
  // A stalled job (worker killed or restarted) must not be replayed on a half-used worktree.
  maxStalledCount: 0,
})
export class PipelineProcessor extends WorkerHost {
  constructor(private readonly pipeline: PipelineService) {
    super();
  }

  /** BullMQ fails a stalled job; make sure its run does not stay "making" forever. */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<RunJob> | undefined, error: Error) {
    if (job?.data?.runId)
      await this.pipeline.failInterrupted(job.data.runId, error.message);
  }

  async process(job: Job<RunJob>) {
    switch (job.name) {
      case PIPELINE_JOBS.PLAN:
        return this.pipeline.plan(job.data.runId);
      case PIPELINE_JOBS.EXECUTE:
        return this.pipeline.execute(job.data.runId);
      case PIPELINE_JOBS.OPEN_PR:
        return this.pipeline.openPr(job.data.runId);
      case PIPELINE_JOBS.GENERATE:
        return this.pipeline.generate(job.data.runId);
      default:
        throw new Error(`Unknown pipeline job ${job.name}`);
    }
  }
}
