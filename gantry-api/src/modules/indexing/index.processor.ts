import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { slugify } from '../../common/utils/slug';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  QUEUES,
  type RunJob,
} from '../../infrastructure/queue/queue.constants';
import {
  AGENT_ADAPTER,
  indexSchema,
  toOutputSchema,
  type AgentAdapter,
  type IndexOutput,
} from '../agents';
import { RunEventsService, RunStateService } from '../events';
import { WorkspacesService } from '../workspaces';
import { INDEX_INSTRUCTIONS, indexPrompt } from '../pipeline/prompts';

/** Clones a repo and maps it into modules, features and endpoints. */
@Processor(QUEUES.INDEX, { concurrency: 1 })
export class IndexProcessor extends WorkerHost {
  private readonly logger = new Logger(IndexProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly state: RunStateService,
    private readonly events: RunEventsService,
    @Inject(AGENT_ADAPTER) private readonly agent: AgentAdapter,
  ) {
    super();
  }

  async process(job: Job<RunJob>) {
    const { runId } = job.data;
    const run = await this.prisma.run.findUniqueOrThrow({
      where: { id: runId },
      include: { repo: true },
    });
    const repo = run.repo;
    const log = (message: string) =>
      void this.events.emit(runId, { type: 'log', message });

    try {
      await this.state.setStatus(runId, 'indexing');
      await this.prisma.repo.update({
        where: { id: repo.id },
        data: { status: 'cloning' },
      });
      log(`Syncing ${repo.fullName} (${repo.defaultBranch})`);
      const clone = await this.workspaces.syncClone(repo, log);
      log(`At commit ${clone.sha.slice(0, 7)}`);

      await this.prisma.repo.update({
        where: { id: repo.id },
        data: { status: 'indexing', localPath: clone.path },
      });
      const step = await this.state.startStep(runId, 'index');
      const result = await this.agent.run({
        role: 'index',
        cwd: clone.path,
        prompt: indexPrompt(repo.fullName),
        instructions: INDEX_INSTRUCTIONS,
        outputSchema: toOutputSchema(indexSchema),
        effort: 'medium',
        onEvent: (event) =>
          void this.events.emit(runId, { ...event, stepId: step.id }),
      });
      const parsed = result.ok
        ? indexSchema.safeParse(result.structured)
        : undefined;
      if (!parsed?.success) {
        const reason = result.error ?? 'Index output did not match the schema';
        await this.state.finishStep(runId, step.id, {
          ok: false,
          summary: reason,
          costUsd: result.costUsd,
        });
        throw new Error(reason);
      }

      await this.saveIndex(repo.id, parsed.data, clone.sha);
      await this.state.finishStep(runId, step.id, {
        ok: true,
        summary: `Found ${parsed.data.modules.length} modules (${parsed.data.language})`,
        costUsd: result.costUsd,
      });
      await this.state.setStatus(runId, 'completed');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Index ${runId} failed: ${message}`);
      await this.prisma.repo.update({
        where: { id: repo.id },
        data: { status: 'failed', error: message },
      });
      await this.events.emit(runId, { type: 'error', message });
      await this.state.setStatus(runId, 'failed', { error: message });
    }
  }

  private async saveIndex(repoId: string, index: IndexOutput, sha: string) {
    const seen = new Set<string>();
    const modules = index.modules.map((module) => {
      let slug = slugify(module.name) || 'module';
      while (seen.has(slug)) slug = `${slug}-x`;
      seen.add(slug);
      return {
        repoId,
        slug,
        name: module.name,
        summary: module.summary,
        paths: module.paths,
        health: module.health,
        healthNote: module.healthNote,
        features: module.features,
        endpoints: module.endpoints,
        testFiles: module.testFiles,
      };
    });
    await this.prisma.$transaction([
      this.prisma.module.deleteMany({ where: { repoId } }),
      this.prisma.module.createMany({ data: modules }),
      this.prisma.repo.update({
        where: { id: repoId },
        data: {
          status: 'ready',
          error: null,
          language: index.language,
          frameworks: index.frameworks,
          installCommand: index.commands.install,
          buildCommand: index.commands.build,
          testCommand: index.commands.test,
          lastIndexedSha: sha,
          lastIndexedAt: new Date(),
        },
      }),
    ]);
  }
}
