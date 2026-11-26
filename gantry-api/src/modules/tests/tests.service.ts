import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { tail } from '../../common/utils/exec';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ActivityService } from '../activity';
import { AlertsService } from '../alerts';
import { WorkspacesService } from '../workspaces';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import {
  compareTests,
  evaluateTestSchedule,
  isRegression,
  parseTestOutput,
  type RegressionComparison,
  type TestMetrics,
  type TestRunStatus,
  type TestRunTrigger,
} from './test-regression-policy';
import type {
  ConfigureTestScheduleDto,
  CreateBaselineDto,
  StartTestRunDto,
} from './tests.dto';

const TEST_TIMEOUT_MS = 15 * 60 * 1000;

type SuiteRun = {
  id: string;
  repoId: string;
  status: string;
  trigger: string;
  command: string;
  actor: string;
  output: string | null;
  error: string | null;
  coveragePercent: number | null;
  testsTotal: number | null;
  testsPassed: number | null;
  testsFailed: number | null;
  failingTests: string[];
  sha: string | null;
  durationMs: number | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
};

type BaselineRow = {
  id: string;
  runId: string;
  coveragePercent: number | null;
  testsTotal: number | null;
  testsPassed: number | null;
  testsFailed: number | null;
  failingTests: string[];
  sha: string | null;
  actor: string;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Owns full-suite test runs, the accepted baseline and the per-run diff (P14). */
@Injectable()
export class TestsService {
  private readonly logger = new Logger(TestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly alerts: AlertsService,
    private readonly workspaces: WorkspacesService,
    @InjectQueue(QUEUES.TESTS)
    private readonly testQueue: Queue<{ runId: string }>,
  ) {}

  /** Schedule config, recent runs, the accepted baseline and the latest diff. */
  async overview(repoId: string) {
    const repo = await this.findRepo(repoId);
    const [runs, baseline] = await Promise.all([
      this.prisma.testSuiteRun.findMany({
        where: { repoId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.testBaseline.findUnique({ where: { repoId } }),
    ]);
    return {
      repoId,
      schedule: {
        enabled: repo.testScheduleEnabled,
        intervalMinutes: repo.testScheduleIntervalMinutes,
        command: repo.testCommand,
        lastTestAt: repo.lastTestAt,
        lastTestStatus: repo.lastTestStatus,
      },
      runs,
      baseline,
      latestDiff: runs.length
        ? this.diff(runs[0], baseline)
        : compareTests(null, null),
    };
  }

  async getRun(repoId: string, runId: string) {
    const run = await this.prisma.testSuiteRun.findFirst({
      where: { id: runId, repoId },
    });
    if (!run) throw new NotFoundException('Test run not found for this repo');
    const baseline = await this.prisma.testBaseline.findUnique({
      where: { repoId },
    });
    return { run, diff: this.diff(run, baseline) };
  }

  /** Updates cadence/command and records who changed it. */
  async configure(repoId: string, dto: ConfigureTestScheduleDto) {
    const repo = await this.findRepo(repoId);
    const command =
      dto.command === undefined
        ? repo.testCommand
        : dto.command?.trim() || null;
    const enabled = dto.enabled ?? repo.testScheduleEnabled;
    if (enabled && !command?.trim())
      throw new BadRequestException(
        'Set a test command before enabling scheduled runs.',
      );
    const updated = await this.prisma.repo.update({
      where: { id: repoId },
      data: {
        testScheduleEnabled: enabled,
        testScheduleIntervalMinutes:
          dto.intervalMinutes ?? repo.testScheduleIntervalMinutes,
        testCommand: command,
      },
    });
    await this.activity.log({
      repoId,
      actor: 'user',
      action: 'tests.schedule_updated',
      entityType: 'repo',
      entityId: repoId,
      summary: `Test schedule ${enabled ? 'enabled' : 'disabled'} (every ${updated.testScheduleIntervalMinutes} minute(s))`,
      before: {
        enabled: repo.testScheduleEnabled,
        intervalMinutes: repo.testScheduleIntervalMinutes,
        command: repo.testCommand,
      },
      after: {
        enabled,
        intervalMinutes: updated.testScheduleIntervalMinutes,
        command,
      },
    });
    return this.overview(repoId);
  }

  /** Enqueues one full-suite run in the repo's clone. */
  async start(
    repoId: string,
    dto: StartTestRunDto = {},
    trigger: TestRunTrigger = 'manual',
  ) {
    const repo = await this.findRepo(repoId);
    const command = repo.testCommand?.trim();
    if (!command)
      throw new BadRequestException('No test command configured for this repo');
    const run = await this.createRun(
      repo,
      command,
      trigger,
      trigger === 'scheduled' ? 'system' : dto.actor?.trim() || 'user',
    );
    await this.testQueue.add('run', { runId: run.id }, { jobId: run.id });
    return run;
  }

  /** Called by the worker's scheduler; dedupes by interval and in-flight state. */
  async startScheduledRuns() {
    const repos = await this.prisma.repo.findMany({
      where: { testScheduleEnabled: true },
      select: {
        id: true,
        testCommand: true,
        testScheduleIntervalMinutes: true,
      },
    });
    for (const repo of repos) {
      const [last, inFlight] = await Promise.all([
        this.prisma.testSuiteRun.findFirst({
          where: { repoId: repo.id },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        }),
        this.prisma.testSuiteRun.findFirst({
          where: {
            repoId: repo.id,
            status: { in: ['pending', 'running'] },
          },
          select: { id: true },
        }),
      ]);
      const decision = evaluateTestSchedule({
        enabled: true,
        testCommand: repo.testCommand,
        intervalMinutes: repo.testScheduleIntervalMinutes,
        lastRunAt: last?.createdAt ?? null,
        inFlight: Boolean(inFlight),
      });
      if (!decision.due) continue;
      try {
        await this.start(repo.id, {}, 'scheduled');
        this.logger.log(
          `Scheduled test run queued for ${repo.id}: ${decision.reason}`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `Scheduled test run skipped for ${repo.id}: ${message}`,
        );
      }
    }
  }

  /** Worker entry point: syncs the clone, runs the suite and parses its output. */
  async runSuite(runId: string) {
    const run = await this.prisma.testSuiteRun.findUnique({
      where: { id: runId },
      include: { repo: true },
    });
    if (!run || run.status !== 'pending') return run ?? null;

    const started = new Date();
    await this.prisma.testSuiteRun.update({
      where: { id: runId },
      data: { status: 'running', startedAt: started },
    });
    await this.prisma.repo.update({
      where: { id: run.repoId },
      data: { lastTestStatus: 'running' },
    });

    let status: TestRunStatus = 'error';
    let output = '';
    let error: string | null = null;
    let sha: string | null = null;
    try {
      const clone = await this.workspaces.syncClone(run.repo);
      sha = clone.sha;
      const lines: string[] = [];
      const result = await this.workspaces.runShell(
        clone.path,
        run.command,
        (line) => {
          if (lines.length < 1000) lines.push(line);
        },
        TEST_TIMEOUT_MS,
      );
      output = tail(lines.join('\n'), 20_000);
      status = result.code === 0 ? 'passed' : 'failed';
      if (result.code !== 0) {
        error = `Test command exited ${result.code}`;
      }
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
      output = tail(output || error, 20_000);
    }

    const metrics = parseTestOutput(output);
    const finished = new Date();
    const completed = await this.prisma.testSuiteRun.update({
      where: { id: runId },
      data: {
        status,
        output,
        error,
        sha,
        coveragePercent: metrics.coveragePercent,
        testsTotal: metrics.total,
        testsPassed: metrics.passed,
        testsFailed: metrics.failed,
        failingTests: metrics.failingTests,
        durationMs: finished.getTime() - started.getTime(),
        finishedAt: finished,
      },
    });
    await this.prisma.repo.update({
      where: { id: run.repoId },
      data: { lastTestAt: finished, lastTestStatus: status },
    });
    await this.activity.log({
      repoId: run.repoId,
      actor: run.actor,
      action: 'tests.run_completed',
      entityType: 'test_suite_run',
      entityId: run.id,
      summary: `Test suite ${status} (${metrics.passed} passed, ${metrics.failed} failed)`,
      after: { status, sha, coveragePercent: metrics.coveragePercent },
    });

    const baseline = await this.prisma.testBaseline.findUnique({
      where: { repoId: run.repoId },
    });
    const diff = this.diff(completed, baseline);
    if (status === 'failed') {
      await this.emitAlert(
        run.repoId,
        run.id,
        'test_failed',
        'warning',
        `Test suite failed for ${run.repo.fullName}`,
        error ?? 'See the test output.',
      );
    }
    if (isRegression(diff)) {
      await this.emitAlert(
        run.repoId,
        run.id,
        'test_regression',
        'critical',
        `Test regression for ${run.repo.fullName}`,
        diff.summary,
      );
    }
    return completed;
  }

  /** Accepts a finished run as the stored comparison point. */
  async acceptBaseline(
    repoId: string,
    runId: string,
    dto: CreateBaselineDto = {},
  ) {
    const run = await this.prisma.testSuiteRun.findFirst({
      where: { id: runId, repoId },
    });
    if (!run) throw new NotFoundException('Test run not found for this repo');
    if (['pending', 'running'].includes(run.status))
      throw new BadRequestException('Wait for the run to finish first');
    const metrics = metricsFor(run);
    const previous = await this.prisma.testBaseline.findUnique({
      where: { repoId },
    });
    const data = {
      runId: run.id,
      coveragePercent: metrics.coveragePercent,
      testsTotal: metrics.total,
      testsPassed: metrics.passed,
      testsFailed: metrics.failed,
      failingTests: metrics.failingTests,
      sha: run.sha,
      actor: dto.actor?.trim() || 'user',
      note: dto.note?.trim() || null,
    };
    const baseline = await this.prisma.testBaseline.upsert({
      where: { repoId },
      create: { repoId, ...data },
      update: data,
    });
    await this.activity.log({
      repoId,
      actor: data.actor,
      action: 'tests.baseline_accepted',
      entityType: 'test_baseline',
      entityId: baseline.id,
      summary: `Accepted test baseline from run ${run.id.slice(0, 8)}`,
      before: previous ? snapshot(previous) : null,
      after: snapshot(baseline),
    });
    return baseline;
  }

  private diff(
    run: SuiteRun,
    baseline: BaselineRow | null,
  ): RegressionComparison {
    return compareTests(
      metricsFor(run),
      baseline ? metricsFor(baseline) : null,
    );
  }

  private async createRun(
    repo: { id: string; testCommand: string | null },
    command: string,
    trigger: TestRunTrigger,
    actor: string,
  ) {
    const run = await this.prisma.testSuiteRun.create({
      data: { repoId: repo.id, command, trigger, actor, status: 'pending' },
    });
    await this.activity.log({
      repoId: repo.id,
      actor,
      action: 'tests.run_started',
      entityType: 'test_suite_run',
      entityId: run.id,
      summary: `Test suite queued (${trigger})`,
      after: { command, trigger },
    });
    return run;
  }

  private async emitAlert(
    repoId: string,
    runId: string,
    trigger: string,
    severity: string,
    title: string,
    summary: string,
  ) {
    try {
      await this.alerts.emit({
        repoId,
        trigger,
        severity,
        title,
        summary: tail(summary, 2000),
        entityType: 'test_suite_run',
        entityId: runId,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Could not emit test alert: ${message}`);
    }
  }

  private findRepo(repoId: string) {
    return this.prisma.repo.findUniqueOrThrow({ where: { id: repoId } });
  }
}

function metricsFor(row: {
  coveragePercent: number | null;
  testsTotal: number | null;
  testsPassed: number | null;
  testsFailed: number | null;
  failingTests: string[];
  output?: string | null;
}): TestMetrics {
  if (
    row.testsTotal !== null &&
    row.testsPassed !== null &&
    row.testsFailed !== null
  ) {
    return {
      total: row.testsTotal,
      passed: row.testsPassed,
      failed: row.testsFailed,
      coveragePercent: row.coveragePercent,
      failingTests: row.failingTests ?? [],
    };
  }
  return parseTestOutput(row.output ?? '');
}

function snapshot(row: BaselineRow) {
  return {
    runId: row.runId,
    coveragePercent: row.coveragePercent,
    testsTotal: row.testsTotal,
    testsPassed: row.testsPassed,
    testsFailed: row.testsFailed,
    failingTests: row.failingTests,
    sha: row.sha,
    actor: row.actor,
  };
}
