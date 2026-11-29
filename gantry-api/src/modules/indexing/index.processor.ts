import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { abortContext } from '../../common/utils/exec';
import { slugify } from '../../common/utils/slug';
import type { Prisma } from '../../generated/prisma/client';
import {
  PrismaService,
  TX_OPTIONS,
} from '../../infrastructure/prisma/prisma.service';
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
import { ActivityService } from '../activity';
import { syncIndexedEndpoints } from '../api-registry/endpoint-sync';
import { replaceIndexedCatalogItems } from '../catalog/catalog-items';
import { RunEventsService, RunStateService } from '../events';
import { WorkspacesService } from '../workspaces';
import { repoOverview } from './repo-overview';
import { readTestCases, syncIndexedTestCases } from './test-cases';
import {
  INDEX_INSTRUCTIONS,
  REBUILD_INSTRUCTIONS,
  indexPrompt,
  rebuildPrompt,
} from '../pipeline/prompts';

/** Clones a repo and maps it into modules, features and endpoints. */
@Processor(QUEUES.INDEX, { concurrency: 1, maxStalledCount: 0 })
export class IndexProcessor extends WorkerHost {
  private readonly logger = new Logger(IndexProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly state: RunStateService,
    private readonly events: RunEventsService,
    private readonly activity: ActivityService,
    @Inject(AGENT_ADAPTER) private readonly agent: AgentAdapter,
  ) {
    super();
  }

  /** A stalled job (worker restarted mid-index) must not leave the repo "indexing" forever. */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<RunJob> | undefined, error: Error) {
    const runId = job?.data?.runId;
    if (!runId) return;
    const message = `Interrupted: ${error.message}. Re-index the repo.`;
    const failed = await this.state.setStatusIf(
      runId,
      ['queued', 'indexing'],
      'failed',
      { error: message },
    );
    if (!failed) return;
    const run = await this.prisma.run.findUnique({ where: { id: runId } });
    if (run?.kind === 'index')
      await this.prisma.repo.update({
        where: { id: run.repoId },
        data: { status: 'failed', error: message },
      });
  }

  /**
   * A cancel is a database write from another process: watch for it and kill the clone or
   * agent this job is running, instead of letting a slow clone run to the end.
   */
  async process(job: Job<RunJob>) {
    const { runId } = job.data;
    if (await this.state.isCancelled(runId)) return;
    const abort = new AbortController();
    const watcher = setInterval(() => {
      void this.state
        .isCancelled(runId)
        .then((cancelled) => cancelled && abort.abort())
        .catch(() => undefined);
    }, 2000);
    try {
      await abortContext.run(abort.signal, () => this.processRun(runId));
    } finally {
      clearInterval(watcher);
    }
  }

  private async processRun(runId: string) {
    const run = await this.prisma.run.findUniqueOrThrow({
      where: { id: runId },
      include: { repo: true },
    });
    const repo = run.repo;
    const log = (message: string) =>
      void this.events.emit(runId, { type: 'log', message });

    // P6: a rebuild run touches one module (or one feature) only.
    if (run.kind === 'rebuild') return this.processRebuild(run, repo, log);

    let step: { id: string } | undefined;
    try {
      await this.state.setStatus(runId, 'indexing');
      await this.prisma.repo.update({
        where: { id: repo.id },
        data: { status: 'cloning' },
      });
      log(`Syncing ${repo.fullName} (${repo.workingBranch})`);
      const clone = await this.workspaces.syncClone(repo, log);
      log(`At commit ${clone.sha.slice(0, 7)}`);

      await this.prisma.repo.update({
        where: { id: repo.id },
        data: { status: 'indexing', localPath: clone.path },
      });
      step = await this.state.startStep(runId, 'index');
      const stepId = step.id;
      const result = await this.agent.run({
        role: 'index',
        cwd: clone.path,
        prompt: indexPrompt(repo.fullName, await repoOverview(clone.path)),
        instructions: INDEX_INSTRUCTIONS,
        outputSchema: toOutputSchema(indexSchema),
        effort: 'medium',
        onEvent: (event) =>
          void this.events.emit(runId, { ...event, stepId: stepId }),
      });
      const parsed = result.ok
        ? indexSchema.safeParse(result.structured)
        : undefined;
      if (!parsed?.success) {
        const reason = result.error ?? 'Index output did not match the schema';
        await this.state.finishStep(runId, stepId, {
          ok: false,
          summary: reason,
          costUsd: result.costUsd,
        });
        throw new Error(reason);
      }

      await this.saveIndex(repo.id, parsed.data, clone.sha);
      await this.scanTests(repo.id, clone.path);
      await this.state.finishStep(runId, stepId, {
        ok: true,
        summary: `Found ${parsed.data.modules.length} modules (${parsed.data.language})`,
        costUsd: result.costUsd,
      });
      await this.state.setStatus(runId, 'completed');
    } catch (error) {
      if (await this.state.isCancelled(runId)) {
        await this.afterCancel(runId, repo.id, step?.id);
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Index ${runId} failed: ${message}`);
      // A step left "running" (e.g. saving the index threw after the agent finished) would stay so forever.
      if (step)
        await this.state
          .finishStep(runId, step.id, { ok: false, summary: message })
          .catch(() => undefined);
      await this.prisma.repo.update({
        where: { id: repo.id },
        data: { status: 'failed', error: message },
      });
      await this.events.emit(runId, { type: 'error', message });
      await this.state.setStatus(runId, 'failed', { error: message });
    }
  }

  /** Reads each module's test files from the clone and records their cases (no model). */
  private async scanTests(repoId: string, root: string) {
    try {
      const modules = await this.prisma.module.findMany({
        where: { repoId, isDeleted: false },
        select: { id: true, testFiles: true },
      });
      for (const module of modules) {
        const cases = await readTestCases(root, module.testFiles);
        await this.prisma.$transaction(
          (tx) => syncIndexedTestCases(tx, module.id, cases),
          TX_OPTIONS,
        );
      }
    } catch (error) {
      // The catalog is already saved; a scan problem must not fail the index.
      this.logger.warn(
        `Test scan failed for ${repoId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** A cancelled index: put the repo back to what it was, and close the step it was in. */
  private async afterCancel(runId: string, repoId: string, stepId?: string) {
    if (stepId)
      await this.state
        .finishStep(runId, stepId, { ok: false, summary: 'Cancelled' })
        .catch(() => undefined);
    const repo = await this.prisma.repo.findUnique({ where: { id: repoId } });
    // Never indexed: nothing to show, so a retry is needed. Indexed before: still usable.
    await this.prisma.repo.update({
      where: { id: repoId },
      data: repo?.lastIndexedAt
        ? { status: 'ready' }
        : { status: 'failed', error: 'Cancelled. Re-index to try again.' },
    });
    await this.events.emit(runId, {
      type: 'log',
      message: 'Indexing cancelled',
    });
  }

  /** Rebuild one module/feature from the code without touching other catalog entries. */
  private async processRebuild(
    run: { id: string; scope: Prisma.JsonValue },
    repo: { fullName: string; workingBranch: string },
    log: (message: string) => void,
  ) {
    const scope = parseScope(run.scope);
    let stepId: string | undefined;
    try {
      const module = await this.prisma.module.findUnique({
        where: { id: scope.moduleId },
        include: { repo: true },
      });
      if (!module) throw new Error('Rebuild target module no longer exists');
      const feature = scope.featureId
        ? await this.prisma.feature.findUnique({
            where: { id: scope.featureId },
          })
        : null;
      const step = await this.state.startStep(run.id, 'index');
      stepId = step.id;
      await this.state.setStatus(run.id, 'indexing');
      log(`Rebuilding ${module.name}${feature ? ` / ${feature.name}` : ''}`);
      const clone = await this.workspaces.syncClone(repo, log);
      log(`At commit ${clone.sha.slice(0, 7)}`);

      const result = await this.agent.run({
        role: 'index',
        cwd: clone.path,
        prompt: rebuildPrompt(repo.fullName, module.name, feature?.name),
        instructions: REBUILD_INSTRUCTIONS,
        outputSchema: toOutputSchema(indexSchema),
        effort: 'medium',
        onEvent: (event) =>
          void this.events.emit(run.id, { ...event, stepId: step.id }),
      });
      const parsed = result.ok
        ? indexSchema.safeParse(result.structured)
        : undefined;
      if (!parsed?.success) {
        const reason =
          result.error ?? 'Rebuild output did not match the schema';
        await this.state.finishStep(run.id, step.id, {
          ok: false,
          summary: reason,
          costUsd: result.costUsd,
        });
        throw new Error(reason);
      }
      const output = parsed.data.modules[0];
      if (!output) throw new Error('Rebuild returned no module');

      await this.applyRebuild(module.id, output, feature?.name);
      await this.scanTests(module.repoId, clone.path);
      const summary = feature
        ? `Rebuilt feature "${feature.name}" in ${module.name}`
        : `Rebuilt module "${module.name}"`;
      await this.state.finishStep(run.id, step.id, {
        ok: true,
        summary,
        costUsd: result.costUsd,
      });
      await this.activity.log({
        repoId: module.repoId,
        actor: scope.actor,
        action: feature ? 'feature.rebuilt' : 'module.rebuilt',
        entityType: feature ? 'feature' : 'module',
        entityId: feature?.id ?? module.id,
        summary,
      });
      await this.state.setStatus(run.id, 'completed');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Rebuild ${run.id} failed: ${message}`);
      if (stepId)
        await this.state
          .finishStep(run.id, stepId, { ok: false, summary: message })
          .catch(() => undefined);
      await this.events.emit(run.id, { type: 'error', message });
      await this.state.setStatus(run.id, 'failed', { error: message });
    }
  }

  /** Applies the scoped agent output, bumps the module version and logs history. */
  private async applyRebuild(
    moduleId: string,
    output: IndexOutput['modules'][number],
    featureName?: string,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.module.findUniqueOrThrow({
        where: { id: moduleId },
      });
      const data: Prisma.ModuleUpdateInput = { version: current.version + 1 };
      const currentFeatures = await tx.feature.findMany({
        where: { moduleId },
        orderBy: { name: 'asc' },
      });
      const currentEndpoints = await tx.endpoint.findMany({
        where: { moduleId },
        orderBy: { path: 'asc' },
      });

      if (featureName) {
        const target = currentFeatures.find(
          (item) =>
            item.name === featureName || item.slug === slugify(featureName),
        );
        const replacement =
          output.features.find(
            (item) =>
              item.name === featureName ||
              slugify(item.name) === slugify(featureName),
          ) ?? output.features[0];
        if (target && replacement) {
          await tx.feature.update({
            where: { id: target.id },
            data: {
              name: replacement.name,
              description: replacement.description,
              userStories: replacement.userStories,
            },
          });
        }
        data.features = (
          await tx.feature.findMany({
            where: { moduleId },
            orderBy: { name: 'asc' },
          })
        ).map((item) => ({
          name: item.name,
          description: item.description,
          userStories: item.userStories,
        })) as Prisma.InputJsonValue;
        data.endpoints = currentEndpoints.map((item) => ({
          method: item.method,
          path: item.path,
          description: item.description,
        })) as Prisma.InputJsonValue;
      } else {
        data.name = output.name;
        data.summary = output.summary;
        data.paths = output.paths;
        data.health = output.health;
        data.healthNote = output.healthNote;
        data.userStories = storiesOf(output);
        data.acceptanceCriteria = output.acceptanceCriteria ?? [];
        data.testFiles = output.testFiles;
        data.features = output.features as Prisma.InputJsonValue;
        data.endpoints = output.endpoints as Prisma.InputJsonValue;

        await tx.feature.deleteMany({ where: { moduleId } });
        const featureSeen = new Set<string>();
        for (const feature of output.features) {
          await tx.feature.create({
            data: {
              moduleId,
              slug: uniqueSlug(featureSeen, feature.name),
              name: feature.name,
              description: feature.description,
              userStories: feature.userStories,
            },
          });
        }
        await syncIndexedEndpoints(tx, moduleId, output.endpoints);
        await tx.screen.deleteMany({ where: { moduleId } });
        const screenSeen = new Set<string>();
        for (const screen of output.screens ?? []) {
          await tx.screen.create({
            data: {
              moduleId,
              slug: uniqueSlug(screenSeen, screen.path || screen.name),
              name: screen.name,
              path: screen.path,
              title: screen.title,
              description: screen.description,
            },
          });
        }
      }

      const saved = await tx.module.update({ where: { id: moduleId }, data });
      if (!featureName) {
        const mirror = await replaceIndexedCatalogItems(
          tx,
          moduleId,
          storiesOf(output),
          output.acceptanceCriteria ?? [],
        );
        saved.userStories = mirror.userStories;
        saved.acceptanceCriteria = mirror.acceptanceCriteria;
      }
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
    }, TX_OPTIONS);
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
      userStories: storiesOf(module),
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
            userStories: storiesOf(module),
            acceptanceCriteria: module.acceptanceCriteria ?? [],
            features: module.features,
            endpoints: module.endpoints,
            testFiles: module.testFiles,
          },
        });
        const mirror = await replaceIndexedCatalogItems(
          tx,
          saved.id,
          storiesOf(module),
          module.acceptanceCriteria,
        );
        saved.userStories = mirror.userStories;
        saved.acceptanceCriteria = mirror.acceptanceCriteria;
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

        await syncIndexedEndpoints(tx, saved.id, module.endpoints);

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
    }, TX_OPTIONS);
  }
}

/** Reads the scope written by IndexingService.startRebuild. */
function parseScope(scope: Prisma.JsonValue) {
  const value = scope as {
    moduleId?: string;
    featureId?: string;
    actor?: string;
  } | null;
  if (!value?.moduleId) throw new Error('Rebuild run is missing its scope');
  return {
    moduleId: value.moduleId,
    featureId: value.featureId,
    actor: value.actor,
  };
}

/** First slug for a module name that isn't taken, adding "-x" on collision. */
/**
 * The module's own user stories, or when the model gave none, the stories of its features
 * (each feature already lists them), so the Stories tab isn't empty after an index.
 */
function storiesOf(module: {
  userStories?: string[];
  features: { userStories: string[] }[];
}) {
  if (module.userStories?.length) return module.userStories;
  return [
    ...new Set(module.features.flatMap((feature) => feature.userStories)),
  ];
}

function uniqueSlug(seen: Set<string>, name: string) {
  let slug = slugify(name) || 'module';
  while (seen.has(slug)) slug = `${slug}-x`;
  seen.add(slug);
  return slug;
}
