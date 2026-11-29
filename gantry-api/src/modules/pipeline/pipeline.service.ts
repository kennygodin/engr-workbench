import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { gantryConfig } from '../../config';
import { abortContext, exec, tail } from '../../common/utils/exec';
import type {
  AutoFixRun,
  Module,
  Prisma,
  Repo,
  Run,
} from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  AGENT_ADAPTER,
  checkerSchema,
  planSchema,
  requirementsGenerationSchema,
  toOutputSchema,
  type AgentAdapter,
  type CheckerOutput,
  type PlanOutput,
} from '../agents';
import { ActivityService } from '../activity';
import { evaluateAutoFixBudget } from '../autonomy/autonomy-policy';
import { RunEventsService, RunStateService } from '../events';
import {
  collectStories,
  documentKind,
  mergeGeneratedRequirements,
  renderRequirementsMarkdown,
  resolveStoryLink,
  type ExistingRequirement,
} from '../requirements/requirements-policy';
import { SecurityService } from '../security';
import { WorkspacesService } from '../workspaces';
import {
  CHECKER_INSTRUCTIONS,
  GENERATION_INSTRUCTIONS,
  MAKER_INSTRUCTIONS,
  PLAN_INSTRUCTIONS,
  checkerFeedback,
  checkerPrompt,
  generationPrompt,
  makerPrompt,
  planPrompt,
  prBody,
  type ModuleContext,
} from './prompts';

type RunWithContext = Run & {
  repo: Repo;
  module: Module | null;
  autoFixRuns: AutoFixRun[];
};

type GenerationScope = {
  moduleId?: string | null;
  requirementId?: string | null;
  mode?: string;
  actor?: string;
};

const MAX_DIFF_FOR_REVIEW = 60_000;
const VERIFY_TIMEOUT_MS = 15 * 60 * 1000;
const DEPLOY_TIMEOUT_MS = 10 * 60 * 1000;

class Cancelled extends Error {}

/**
 * The change pipeline: plan → (person approves) → maker → checker → verify → (person approves) → PR.
 * A checker rejection or failing tests send the run back to the maker, up to PIPELINE_MAX_ATTEMPTS.
 */
@Injectable()
export class PipelineService {
  private readonly logger = new Logger(PipelineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly state: RunStateService,
    private readonly events: RunEventsService,
    private readonly activity: ActivityService,
    private readonly security: SecurityService,
    @Inject(AGENT_ADAPTER) private readonly agent: AgentAdapter,
    @Inject(gantryConfig.KEY)
    private readonly config: ConfigType<typeof gantryConfig>,
  ) {}

  async plan(runId: string) {
    await this.guard(runId, async (run) => {
      await this.state.setStatus(runId, 'planning');
      const worktree = await this.ensureWorktree(run);
      const step = await this.state.startStep(runId, 'plan');
      const result = await this.agent.run({
        role: 'plan',
        cwd: worktree,
        prompt: planPrompt({
          request: run.prompt ?? '',
          repo: run.repo,
          module: moduleContext(run.module),
          feedback: run.planFeedback,
          previousPlan: (run.plan as PlanOutput | null) ?? null,
        }),
        instructions: PLAN_INSTRUCTIONS,
        outputSchema: toOutputSchema(planSchema),
        effort: 'high',
        onEvent: (event) =>
          void this.events.emit(runId, { ...event, stepId: step.id }),
      });
      const parsed = result.ok
        ? planSchema.safeParse(result.structured)
        : undefined;
      if (!parsed?.success) {
        const reason = result.error ?? 'Plan did not match the schema';
        await this.state.finishStep(runId, step.id, {
          ok: false,
          summary: reason,
          costUsd: result.costUsd,
        });
        throw new Error(reason);
      }
      await this.state.finishStep(runId, step.id, {
        ok: true,
        summary: parsed.data.summary,
        output: parsed.data,
        costUsd: result.costUsd,
      });
      // Not if the run was cancelled while the planner was working.
      await this.state.setStatusIf(
        runId,
        ['planning'],
        'awaiting_plan_approval',
        { plan: parsed.data },
      );
    });
  }

  /**
   * P16: read-only generation on the change pipeline. The agent reads the default-branch
   * clone, never edits files, and its structured output becomes Requirement/Document rows.
   * No plan approval, maker, checker or PR is involved in a generation run.
   */
  async generate(runId: string) {
    await this.guard(runId, async (run) => {
      await this.state.setStatus(runId, 'generating');
      const scope = (run.scope ?? {}) as GenerationScope;
      const mode = ['requirements', 'documentation', 'both'].includes(
        scope.mode ?? '',
      )
        ? (scope.mode as string)
        : 'requirements';
      const clone = await this.workspaces.syncClone(run.repo);
      const step = await this.state.startStep(runId, 'generate');
      const existingRows = await this.prisma.requirement.findMany({
        where: { repoId: run.repoId },
        orderBy: { createdAt: 'asc' },
      });
      const existing: ExistingRequirement[] = existingRows.map((row) => ({
        ...row,
        story: row.story ?? null,
        acceptanceCriteria: row.acceptanceCriteria ?? [],
      }));
      const requirement = scope.requirementId
        ? await this.prisma.requirement.findFirst({
            where: { id: scope.requirementId, repoId: run.repoId },
          })
        : null;

      const result = await this.agent.run({
        role: 'plan',
        cwd: clone.path,
        prompt: generationPrompt({
          repo: {
            fullName: run.repo.fullName,
            language: run.repo.language,
            frameworks: run.repo.frameworks,
            testCommand: run.repo.testCommand,
            buildCommand: run.repo.buildCommand,
          },
          module: run.module
            ? {
                name: run.module.name,
                summary: run.module.summary,
                paths: run.module.paths,
                features: run.module.features,
                endpoints: run.module.endpoints,
                testFiles: run.module.testFiles,
                userStories: run.module.userStories,
              }
            : null,
          mode,
          requirement: requirement
            ? {
                key: requirement.key,
                title: requirement.title,
                body: requirement.body,
                story: requirement.story,
                acceptanceCriteria: requirement.acceptanceCriteria,
              }
            : null,
          existing: existing.map((row) => ({ key: row.key, title: row.title })),
        }),
        instructions: GENERATION_INSTRUCTIONS,
        outputSchema: toOutputSchema(requirementsGenerationSchema),
        effort: 'high',
        onEvent: (event) =>
          void this.events.emit(runId, { ...event, stepId: step.id }),
      });
      const parsed = result.ok
        ? requirementsGenerationSchema.safeParse(result.structured)
        : undefined;
      if (!parsed?.success) {
        const reason = result.error ?? 'Generation did not match the schema';
        await this.state.finishStep(runId, step.id, {
          ok: false,
          summary: reason,
          costUsd: result.costUsd,
        });
        throw new Error(reason);
      }

      const seeds = mergeGeneratedRequirements(
        existing,
        mode === 'documentation' ? [] : parsed.data.requirements,
      );
      const stories = collectStories(run.module);
      const documents =
        mode === 'documentation' && parsed.data.documents.length === 0
          ? [
              {
                kind: 'requirements',
                title: `${run.module?.name ?? run.repo.fullName} requirements`,
                content: renderRequirementsMarkdown({
                  repoFullName: run.repo.fullName,
                  moduleName: run.module?.name ?? null,
                  requirements: (mode === 'documentation'
                    ? existing
                    : seeds
                  ).map((requirement) => ({
                    key: requirement.key,
                    title: requirement.title,
                    body: requirement.body,
                    story: resolveStoryLink(requirement.story, stories).story,
                    acceptanceCriteria: requirement.acceptanceCriteria,
                  })),
                }),
              },
            ]
          : parsed.data.documents;

      await this.prisma.$transaction(async (tx) => {
        for (const seed of seeds) {
          const story = resolveStoryLink(seed.story, stories).story;
          if (seed.id) {
            await tx.requirement.update({
              where: { id: seed.id },
              data: {
                title: seed.title,
                body: seed.body,
                story,
                acceptanceCriteria: seed.acceptanceCriteria,
                generatedByRunId: run.id,
              },
            });
          } else {
            await tx.requirement.create({
              data: {
                repoId: run.repoId,
                moduleId: scope.moduleId ?? requirement?.moduleId ?? null,
                key: seed.key,
                title: seed.title,
                body: seed.body,
                story,
                acceptanceCriteria: seed.acceptanceCriteria,
                status: 'draft',
                source: 'generated',
                generatedByRunId: run.id,
                actor: 'system',
              },
            });
          }
        }
        for (const document of documents) {
          await tx.document.create({
            data: {
              repoId: run.repoId,
              moduleId: scope.moduleId ?? null,
              requirementId: requirement?.id ?? null,
              generatedByRunId: run.id,
              kind: documentKind(document.kind),
              title: document.title,
              content: document.content,
              actor: 'system',
            },
          });
        }
      });

      const summary = `Generated ${seeds.length} requirements and ${documents.length} documents: ${parsed.data.summary}`;
      await this.state.finishStep(runId, step.id, {
        ok: true,
        summary,
        output: parsed.data,
        costUsd: result.costUsd,
      });
      await this.activity.log({
        repoId: run.repoId,
        actor: scope.actor,
        action: 'requirements.generated',
        entityType: 'run',
        entityId: runId,
        summary,
        after: asJson({
          requirements: seeds.length,
          documents: documents.length,
        }),
      });
      await this.state.setStatusIf(runId, ['generating'], 'completed');
    });
  }

  async execute(runId: string) {
    await this.guard(runId, async (run) => {
      const plan = planSchema.parse(run.plan);
      const worktree = await this.ensureWorktree(run);
      const baseSha = run.baseSha ?? '';
      const module = moduleContext(run.module);
      const autoFix = run.autoFixRuns[0] ?? null;
      const baseMax = Math.max(1, this.config.pipelineMaxAttempts);
      const extra = autoFix ? Math.max(0, autoFix.maxAttempts) : 0;
      const maxAttempts = baseMax + extra;
      const budget = autoFix
        ? {
            id: autoFix.id,
            turns: autoFix.turns,
            costUsd: Number(autoFix.costUsd),
            extraAttempt: 0,
            startedAt: Date.now(),
          }
        : null;
      let feedback: string | null = null;
      let budgetReason: string | null = null;
      let checkerApproved = false;
      let verifyPassed: boolean | null = null;

      if (budget) {
        await this.saveAutoFix(budget.id, {
          status: 'running',
          branch: run.branch,
          baseSha: run.baseSha,
          error: null,
        });
      }

      try {
        for (let attempt = run.attempt + 1; attempt <= maxAttempts; attempt++) {
          // P15: extra attempts only run for an auto-fix run and are capped.
          if (budget && attempt > baseMax) {
            const decision = evaluateAutoFixBudget({
              enabled: this.config.autoFixEnabled && run.repo.autoFixEnabled,
              attempt: budget.extraAttempt,
              maxAttempts: extra,
              turns: budget.turns,
              maxTurns: autoFix?.maxTurns ?? 0,
              costUsd: budget.costUsd,
              maxCostUsd: Number(autoFix?.maxCostUsd ?? 0),
              elapsedMs: Date.now() - budget.startedAt,
              maxDurationMs: autoFix?.maxDurationMs ?? 0,
              branch: run.branch ?? '',
              defaultBranch: run.baseBranch ?? run.repo.workingBranch,
            });
            if (!decision.allowed) {
              budgetReason = decision.reason;
              break;
            }
          }

          await this.state.setStatus(runId, 'making', { attempt });

          // Maker
          const makerStep = await this.state.startStep(runId, 'maker', attempt);
          const made = await this.agent.run({
            role: 'maker',
            cwd: worktree,
            prompt: makerPrompt({
              request: run.prompt ?? '',
              plan,
              repo: run.repo,
              module,
              attempt,
              feedback,
            }),
            instructions: MAKER_INSTRUCTIONS,
            effort: 'high',
            onEvent: (event) =>
              void this.events.emit(runId, { ...event, stepId: makerStep.id }),
          });
          await this.throwIfCancelled(runId);
          const committed = made.ok
            ? await this.workspaces.commitAll(
                worktree,
                `gantry: ${shortTitle(run.prompt)} (attempt ${attempt})`,
              )
            : false;
          const { stat, patch } = await this.workspaces.diff(worktree, baseSha);
          await this.state.finishStep(runId, makerStep.id, {
            ok: made.ok && Boolean(patch),
            summary: made.ok
              ? committed
                ? made.summary
                : `No new changes. ${made.summary}`
              : made.summary,
            output: { diffStat: stat },
            costUsd: made.costUsd,
          });
          if (budget) {
            budget.turns += made.numTurns;
            budget.costUsd += made.costUsd;
            budget.extraAttempt = Math.max(0, attempt - baseMax);
            await this.saveAutoFix(budget.id, {
              attempt: budget.extraAttempt,
              turns: budget.turns,
              costUsd: budget.costUsd,
              elapsedMs: Date.now() - budget.startedAt,
            });
          }
          if (!made.ok) {
            // A model failure (after the adapter's own retries) costs one attempt, not the run.
            feedback = `The previous attempt crashed before finishing: ${tail(made.summary, 500)}. Continue implementing the plan; check what is already done in the files first.`;
            void this.events.emit(runId, {
              type: 'error',
              message: `Maker failed on attempt ${attempt}: ${tail(made.summary, 300)}`,
            });
            if (attempt >= maxAttempts)
              throw new Error(`Maker failed: ${made.summary}`);
            continue;
          }
          if (!patch) {
            feedback = 'You did not change any files. Implement the plan.';
            continue;
          }
          await this.prisma.run.update({
            where: { id: runId },
            data: { diff: patch },
          });

          // Checker
          await this.state.setStatus(runId, 'checking');
          // The adapter already retries bad output and rate limits; one more try covers a
          // run of bad luck without sending the same diff back to the maker.
          const runCheck = () =>
            this.check(run, plan, module, worktree, stat, patch, attempt);
          const verdict = await runCheck().catch(async (error: unknown) => {
            await this.throwIfCancelled(runId);
            void this.events.emit(runId, {
              type: 'error',
              message: `Checker failed, trying once more: ${error instanceof Error ? error.message : String(error)}`,
            });
            return runCheck();
          });
          checkerApproved = verdict.verdict === 'approve';
          if (budget) {
            budget.turns += verdict.numTurns;
            budget.costUsd += verdict.costUsd;
            await this.saveAutoFix(budget.id, {
              turns: budget.turns,
              costUsd: budget.costUsd,
            });
          }
          await this.throwIfCancelled(runId);
          if (verdict.verdict === 'reject') {
            feedback = checkerFeedback(verdict);
            continue;
          }

          // Verify
          await this.state.setStatus(runId, 'verifying');
          const verify = await this.verify(run, worktree, attempt);
          verifyPassed = verify.passed;
          await this.throwIfCancelled(runId);
          if (verify.passed === false) {
            feedback = `The tests failed (\`${verify.command}\`). Output:\n${tail(verify.output, 6000)}`;
            continue;
          }

          if (budget) {
            await this.saveAutoFix(budget.id, {
              status: 'awaiting_approval',
              checkerApproved,
              verifyPassed,
              attempt: budget.extraAttempt,
              turns: budget.turns,
              costUsd: budget.costUsd,
              elapsedMs: Date.now() - budget.startedAt,
            });
          }
          await this.state.setStatusIf(
            runId,
            ['verifying', 'making', 'checking'],
            'awaiting_change_approval',
          );
          return;
        }

        throw new Error(
          budgetReason
            ? `Autonomous resolution stopped: ${budgetReason}. Last problem:\n${feedback ?? 'unknown'}`
            : `Stopped after ${maxAttempts} attempts. Last problem:\n${feedback ?? 'unknown'}`,
        );
      } catch (error) {
        if (budget && !(error instanceof Cancelled)) {
          const message =
            error instanceof Error ? error.message : String(error);
          await this.saveAutoFix(budget.id, {
            status: 'failed',
            error: message,
            turns: budget.turns,
            costUsd: budget.costUsd,
            elapsedMs: Date.now() - budget.startedAt,
          });
        }
        throw error;
      }
    });
  }

  async openPr(runId: string) {
    await this.guard(runId, async (run) => {
      await this.state.setStatus(runId, 'opening_pr');
      const step = await this.state.startStep(runId, 'pr');
      const plan = planSchema.parse(run.plan);
      const url = await this.workspaces.pushAndOpenPr(
        run.repo,
        run.worktreePath ?? '',
        run.branch ?? '',
        {
          title: shortTitle(run.prompt, 70),
          body: prBody({
            runId,
            request: run.prompt ?? '',
            plan,
            checker: (run.checkerVerdict as CheckerOutput | null) ?? null,
            verifyPassed: run.verifyPassed,
            verifyCommand: run.repo.testCommand ?? run.repo.buildCommand,
          }),
        },
        run.baseBranch,
      );
      await this.state.finishStep(runId, step.id, { ok: true, summary: url });
      await this.state.setStatus(runId, 'pr_opened', { prUrl: url });
      const autoFix = run.autoFixRuns[0];
      if (autoFix) {
        await this.saveAutoFix(autoFix.id, {
          status: 'completed',
          error: null,
        });
      }
      await this.deploy(run, run.worktreePath ?? '');
    });
  }

  /** Runs the repo's deployCommand (if any) in the run's worktree and records the result on the repo. */
  private async deploy(run: RunWithContext, worktree: string) {
    const command = run.repo.deployCommand;
    if (!command) return;
    await this.security.assertDeployAllowed(run.repo.id);
    const step = await this.state.startStep(run.id, 'deploy');
    const log = (message: string) =>
      void this.events.emit(run.id, { type: 'log', message });
    log(`$ ${command}`);
    const result = await this.workspaces.runShell(
      worktree,
      command,
      log,
      DEPLOY_TIMEOUT_MS,
    );
    const output = (result.stdout + result.stderr).trim();
    const status = result.code === 0 ? 'ok' : 'failed';
    const shaResult = await exec('git', ['-C', worktree, 'rev-parse', 'HEAD']);
    const actor = run.requestedBy || 'user';
    const deployment = await this.prisma.deployment.create({
      data: {
        repoId: run.repo.id,
        runId: run.id,
        kind: 'deploy',
        status,
        command,
        environment: run.repo.deployEnvironment,
        sha: shaResult.code === 0 ? shaResult.stdout.trim() : null,
        output: tail(output, 2_000),
        actor,
      },
    });
    await this.prisma.repo.update({
      where: { id: run.repo.id },
      data: {
        lastDeployAt: new Date(),
        lastDeployStatus: status,
        lastDeployOutput: tail(output, 2_000),
      },
    });
    await this.prisma.activityLog.create({
      data: {
        repoId: run.repo.id,
        actor,
        action: 'repo.deployed',
        entityType: 'deployment',
        entityId: deployment.id,
        summary: `$ ${command.slice(0, 100)} → ${status}`,
        after: { status, deploymentId: deployment.id },
      },
    });
    await this.state.finishStep(run.id, step.id, {
      ok: result.code === 0,
      summary: `$ ${command.slice(0, 100)} ${result.code === 0 ? 'ok' : 'failed'}`,
    });
  }

  private async check(
    run: RunWithContext,
    plan: PlanOutput,
    module: ModuleContext | null,
    worktree: string,
    stat: string,
    patch: string,
    attempt: number,
  ): Promise<CheckerOutput & { costUsd: number; numTurns: number }> {
    const step = await this.state.startStep(run.id, 'checker', attempt);
    const result = await this.agent.run({
      role: 'checker',
      cwd: worktree,
      prompt: checkerPrompt({
        request: run.prompt ?? '',
        plan,
        module,
        diffStat: stat,
        diff:
          patch.length > MAX_DIFF_FOR_REVIEW
            ? `${patch.slice(0, MAX_DIFF_FOR_REVIEW)}\n… diff truncated; read the files for the rest.`
            : patch,
      }),
      instructions: CHECKER_INSTRUCTIONS,
      outputSchema: toOutputSchema(checkerSchema),
      effort: 'high',
      onEvent: (event) =>
        void this.events.emit(run.id, { ...event, stepId: step.id }),
    });
    const parsed = result.ok
      ? checkerSchema.safeParse(result.structured)
      : undefined;
    if (!parsed?.success) {
      const reason = result.error ?? 'Checker output did not match the schema';
      await this.state.finishStep(run.id, step.id, {
        ok: false,
        summary: reason,
        costUsd: result.costUsd,
      });
      throw new Error(`Checker failed: ${reason}`);
    }
    await this.prisma.run.update({
      where: { id: run.id },
      data: { checkerVerdict: parsed.data },
    });
    await this.state.finishStep(run.id, step.id, {
      ok: parsed.data.verdict === 'approve',
      summary: `${parsed.data.verdict}: ${parsed.data.summary}`,
      output: parsed.data,
      costUsd: result.costUsd,
    });
    return {
      ...parsed.data,
      costUsd: result.costUsd,
      numTurns: result.numTurns,
    };
  }

  /** Install, then test (or build when there are no tests). passed is null when nothing is configured. */
  private async verify(run: RunWithContext, worktree: string, attempt: number) {
    const command = run.repo.testCommand ?? run.repo.buildCommand;
    const step = await this.state.startStep(run.id, 'verify', attempt);
    if (!command) {
      await this.state.finishStep(run.id, step.id, {
        ok: true,
        summary: 'No test or build command configured; skipped',
      });
      await this.prisma.run.update({
        where: { id: run.id },
        data: { verifyPassed: null, verifyOutput: null },
      });
      return { passed: null, command: null, output: '' };
    }
    const log = (line: string) =>
      void this.events.emit(run.id, {
        type: 'log',
        stepId: step.id,
        message: line,
      });

    let output = '';
    // A fresh worktree has no node_modules; guess the install from the lockfile when none is set.
    const installCommand =
      run.repo.installCommand ?? guessNodeInstall(worktree);
    if (installCommand) {
      log(`$ ${installCommand}`);
      const install = await this.workspaces.runShell(
        worktree,
        installCommand,
        log,
        VERIFY_TIMEOUT_MS,
      );
      output += install.stdout + install.stderr;
      if (install.code !== 0) {
        return this.finishVerify(
          run.id,
          step.id,
          false,
          installCommand,
          output,
        );
      }
    }
    log(`$ ${command}`);
    const result = await this.workspaces.runShell(
      worktree,
      command,
      log,
      VERIFY_TIMEOUT_MS,
    );
    output += result.stdout + result.stderr;
    return this.finishVerify(
      run.id,
      step.id,
      result.code === 0,
      command,
      output,
    );
  }

  private async finishVerify(
    runId: string,
    stepId: string,
    passed: boolean,
    command: string,
    output: string,
  ) {
    await this.prisma.run.update({
      where: { id: runId },
      data: { verifyPassed: passed, verifyOutput: tail(output, 20_000) },
    });
    await this.state.finishStep(runId, stepId, {
      ok: passed,
      summary: `${command} ${passed ? 'passed' : 'failed'}`,
    });
    return { passed, command, output };
  }

  private async ensureWorktree(run: RunWithContext) {
    if (run.worktreePath && run.baseSha) return run.worktreePath;
    await this.workspaces.syncClone(run.repo);
    const worktree = await this.workspaces.createWorktree(
      run.repo,
      run.id,
      run.baseBranch,
    );
    await this.prisma.run.update({
      where: { id: run.id },
      data: {
        worktreePath: worktree.path,
        branch: worktree.branch,
        baseSha: worktree.baseSha,
      },
    });
    run.worktreePath = worktree.path;
    run.branch = worktree.branch;
    run.baseSha = worktree.baseSha;
    await this.events.emit(run.id, {
      type: 'log',
      message: `Worktree ready on branch ${worktree.branch} from ${worktree.baseSha.slice(0, 7)}`,
    });
    return worktree.path;
  }

  /** Loads the run, runs the work, and turns any failure into a failed run with a reason. */
  private async guard(
    runId: string,
    work: (run: RunWithContext) => Promise<void>,
  ) {
    const run = await this.prisma.run.findUnique({
      where: { id: runId },
      include: {
        repo: true,
        module: true,
        autoFixRuns: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!run || run.status === 'cancelled') return;
    // A cancel is a database write from another process, so watch for it and kill whatever
    // this job is running (agent, install, tests) instead of waiting for the next check.
    const abort = new AbortController();
    const watcher = setInterval(() => {
      void this.state
        .isCancelled(runId)
        .then((cancelled) => cancelled && abort.abort())
        .catch(() => undefined);
    }, 2000);
    try {
      await abortContext.run(abort.signal, () => work(run));
    } catch (error) {
      if (error instanceof Cancelled || abort.signal.aborted) {
        await this.events.emit(runId, {
          type: 'log',
          message: 'Run cancelled',
        });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      if (await this.state.isCancelled(runId)) return;
      this.logger.error(`Run ${runId} failed: ${message}`);
      await this.events.emit(runId, { type: 'error', message });
      await this.state.setStatus(runId, 'failed', { error: message });
    } finally {
      clearInterval(watcher);
    }
  }

  private async throwIfCancelled(runId: string) {
    if (await this.state.isCancelled(runId)) throw new Cancelled();
  }

  private saveAutoFix(id: string, data: Prisma.AutoFixRunUpdateInput) {
    return this.prisma.autoFixRun.update({ where: { id }, data });
  }
}

function moduleContext(module: Module | null): ModuleContext | null {
  if (!module) return null;
  return {
    name: module.name,
    summary: module.summary,
    paths: module.paths,
    features: module.features as Prisma.JsonValue,
    endpoints: module.endpoints as Prisma.JsonValue,
    testFiles: module.testFiles,
  };
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function shortTitle(prompt: string | null, max = 60) {
  const line = (prompt ?? 'change').split('\n')[0].trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** Install command for a Node project without node_modules, picked from its lockfile. */
function guessNodeInstall(worktree: string): string | null {
  const has = (file: string) => existsSync(join(worktree, file));
  if (!has('package.json') || has('node_modules')) return null;
  if (has('bun.lock') || has('bun.lockb'))
    return 'bun install --frozen-lockfile';
  if (has('pnpm-lock.yaml')) return 'pnpm install --frozen-lockfile';
  if (has('yarn.lock')) return 'yarn install --frozen-lockfile';
  if (has('package-lock.json')) return 'npm ci --no-audit --no-fund';
  return 'npm install --no-audit --no-fund';
}
