/** Worker integration: a queued suite is executed by the real BullMQ worker against Postgres. */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { PrismaService } from '../../src/infrastructure/prisma/prisma.service';
import { TestsService } from '../../src/modules/tests/tests.service';
import { WorkerModule } from '../../src/worker.module';

const run = process.env.GANTRY_INTEGRATION === '1' ? describe : describe.skip;

async function git(args: string[], cwd: string): Promise<void> {
  const child = spawn('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  const code = await new Promise<number>((resolveCode) => {
    child.on('exit', (value) => resolveCode(value ?? 1));
  });
  if (code !== 0) throw new Error(`git ${args.join(' ')} failed: ${stderr}`);
}

run('Worker integration', () => {
  let app: INestApplicationContext;
  let prisma: PrismaService;
  let tests: TestsService;
  let dataDir: string;
  let repoId: string;
  const fullName = `integration/worker-${randomUUID().slice(0, 8)}`;

  beforeAll(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'gantry-worker-it-'));
    process.env.GANTRY_DATA_DIR = dataDir;
    const clone = join(dataDir, 'repos', fullName.replace('/', '__'));
    await git(['init', '-b', 'main', clone], dataDir);
    await writeFile(join(clone, 'README.md'), 'integration fixture\n');
    await git(['config', 'user.email', 'ci@gantry.test'], clone);
    await git(['config', 'user.name', 'Gantry CI'], clone);
    await git(['add', 'README.md'], clone);
    await git(['commit', '-q', '-m', 'fixture'], clone);
    // A local origin keeps syncClone entirely offline: no gh CLI or network.
    await git(['remote', 'add', 'origin', clone], clone);

    app = await NestFactory.createApplicationContext(WorkerModule, {
      logger: false,
    });
    await app.init();
    prisma = app.get(PrismaService);
    tests = app.get(TestsService);
    const repo = await prisma.repo.create({
      data: {
        fullName,
        url: `https://example.invalid/${fullName}`,
        defaultBranch: 'main',
        status: 'ready',
        testCommand: 'echo "1 passed"',
      },
    });
    repoId = repo.id;
  });

  afterAll(async () => {
    if (app) {
      await prisma.testSuiteRun.deleteMany({ where: { repoId } });
      await prisma.repo.delete({ where: { id: repoId } });
      await app.close();
    }
    if (dataDir) await rm(dataDir, { recursive: true, force: true });
  });

  it('executes a queued test suite and stores its parsed result', async () => {
    const queued = await tests.start(repoId, { actor: 'ci' });
    expect(queued.status).toBe('pending');

    const deadline = Date.now() + 30_000;
    let finished;
    while (Date.now() < deadline) {
      finished = await prisma.testSuiteRun.findUnique({
        where: { id: queued.id },
      });
      if (finished && !['pending', 'running'].includes(finished.status)) break;
      await Bun.sleep(200);
    }

    expect(finished?.status).toBe('passed');
    expect(finished?.testsPassed).toBe(1);
    expect(finished?.testsFailed).toBe(0);
    expect(finished?.sha).toBeString();
    const updatedRepo = await prisma.repo.findUniqueOrThrow({
      where: { id: repoId },
    });
    expect(updatedRepo.lastTestStatus).toBe('passed');
  });
});
