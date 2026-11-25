import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { slugify } from '../../common/utils/slug';
import type { Prisma } from '../../generated/prisma/client';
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

  /**
   * Upserts modules by slug and keeps a `ModuleVersion` row per re-index, so history
   * survives (Blocker #1 in docs/MEMORY.md §4). Modules the index no longer mentions
   * are soft-deleted instead of destroyed.
   */
  private async saveIndex(repoId: string, index: IndexOutput, sha: string) {
    const seen = new Set<string>();
    const previous = new Map<string, number>();
    const existing = await this.prisma.module.findMany({
      where: { repoId },
      select: { id: true, slug: true, version: true },
    });
    for (const module of existing) previous.set(module.slug, module.version);

    const modules = index.modules.map((module) => ({
      slug: uniqueSlug(seen, module.name),
      name: module.name,
      summary: module.summary,
      paths: module.paths,
      health: module.health,
      healthNote: module.healthNote,
      features: module.features,
      endpoints: module.endpoints,
      testFiles: module.testFiles,
      userStories: module.userStories ?? [],
      acceptanceCriteria: module.acceptanceCriteria ?? [],
      screens: module.screens ?? [],
    }));

    await this.prisma.$transaction(async (tx) => {
      await tx.repo.update({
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
      });

      for (const module of modules) {
        const { screens, ...moduleData } = module;
        const saved = await tx.module.upsert({
          where: { repoId_slug: { repoId, slug: module.slug } },
          create: { repoId, ...moduleData, version: 1 },
          update: {
            isDeleted: false,
            version: (previous.get(module.slug) ?? 0) + 1,
            name: module.name,
            summary: module.summary,
            paths: module.paths,
            health: module.health,
            healthNote: module.healthNote,
            userStories: module.userStories ?? [],
            acceptanceCriteria: module.acceptanceCriteria ?? [],
            features: module.features,
            endpoints: module.endpoints,
            testFiles: module.testFiles,
          },
        });
        await tx.moduleVersion.create({
          data: {
            moduleId: saved.id,
            version: saved.version,
            name: saved.name,
            summary: saved.summary,
            paths: saved.paths,
            health: saved.health,
            healthNote: saved.healthNote,
            userStories: saved.userStories ?? [],
            acceptanceCriteria: saved.acceptanceCriteria ?? [],
            features: saved.features as Prisma.InputJsonValue,
            endpoints: saved.endpoints as Prisma.InputJsonValue,
            testFiles: saved.testFiles,
          },
        });

        // First-class catalog entities (P5): re-index replaces the indexed
        // features/endpoints while keeping the JSON snapshot for agent prompts.
        await tx.feature.deleteMany({ where: { moduleId: saved.id } });
        const featureSeen = new Set<string>();
        for (const feature of module.features) {
          await tx.feature.create({
            data: {
              moduleId: saved.id,
              slug: uniqueSlug(featureSeen, feature.name),
              name: feature.name,
              description: feature.description,
              userStories: feature.userStories,
            },
          });
        }

        await tx.endpoint.deleteMany({ where: { moduleId: saved.id } });
        const endpointSeen = new Set<string>();
        for (const endpoint of module.endpoints) {
          await tx.endpoint.create({
            data: {
              moduleId: saved.id,
              slug: uniqueSlug(
                endpointSeen,
                `${endpoint.method} ${endpoint.path}`,
              ),
              method: endpoint.method,
              path: endpoint.path,
              description: endpoint.description,
            },
          });
        }

        await tx.screen.deleteMany({ where: { moduleId: saved.id } });
        const screenSeen = new Set<string>();
        for (const screen of screens ?? []) {
          await tx.screen.create({
            data: {
              moduleId: saved.id,
              slug: uniqueSlug(screenSeen, screen.path || screen.name),
              name: screen.name,
              path: screen.path,
              title: screen.title,
              description: screen.description,
            },
          });
        }
      }

      for (const module of existing.filter((m) => !seen.has(m.slug))) {
        await tx.module.update({
          where: { id: module.id },
          data: { isDeleted: true },
        });
      }
    });
  }
}

/** First slug for a module name that isn't taken, adding "-x" on collision. */
function uniqueSlug(seen: Set<string>, name: string) {
  let slug = slugify(name) || 'module';
  while (seen.has(slug)) slug = `${slug}-x`;
  seen.add(slug);
  return slug;
}
