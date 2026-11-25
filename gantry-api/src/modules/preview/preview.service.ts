import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { spawn } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tail } from '../../common/utils/exec';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

const PREVIEW_WAIT_MS = 15_000;

/** Runs a repo's preview command in a change worktree and records the URL on the run. */
@Injectable()
export class PreviewService {
  constructor(private readonly prisma: PrismaService) {}

  async start(runId: string, input: { command?: string; port?: number } = {}) {
    const run = await this.prisma.run.findUnique({
      where: { id: runId },
      include: { repo: true },
    });
    if (!run) throw new NotFoundException('Run not found');
    if (run.previewStatus === 'running' && run.previewUrl)
      return this.get(runId);

    const command = (input.command ?? run.repo.previewCommand ?? '').trim();
    if (!command) {
      throw new BadRequestException(
        'Set a preview command in the repository run config first',
      );
    }
    const cwd = run.worktreePath ?? run.repo.localPath;
    if (!cwd) throw new BadRequestException('This run has no worktree yet');

    const port = input.port ?? run.repo.previewPort ?? (await freePort(4300));
    const logPath = this.logPath(runId);
    await writeFile(logPath, '', 'utf8');
    const fd = openSync(logPath, 'a');
    const child = spawn('sh', ['-c', command], {
      cwd,
      detached: true,
      env: { ...process.env, PORT: String(port) },
      stdio: ['ignore', fd, fd],
    });
    closeSync(fd);
    child.unref();

    const url = `http://localhost:${port}`;
    const reachable = await waitFor(url, PREVIEW_WAIT_MS);
    const output = tail(await readFile(logPath, 'utf8'), 4000);
    if (!reachable) {
      if (child.pid) this.kill(child.pid);
      await this.prisma.run.update({
        where: { id: runId },
        data: {
          previewStatus: 'failed',
          previewUrl: null,
          previewPid: null,
          previewPort: port,
          previewOutput: output,
        },
      });
      throw new BadRequestException(
        `Preview did not become reachable at ${url}: ${output.slice(-500) || 'no output'}`,
      );
    }

    return this.prisma.run.update({
      where: { id: runId },
      data: {
        previewStatus: 'running',
        previewUrl: url,
        previewPid: child.pid ?? null,
        previewPort: port,
        previewOutput: output,
      },
    });
  }

  async stop(runId: string) {
    const run = await this.prisma.run.findUnique({ where: { id: runId } });
    if (!run) throw new NotFoundException('Run not found');
    if (run.previewPid) this.kill(run.previewPid);
    return this.prisma.run.update({
      where: { id: runId },
      data: {
        previewStatus: 'stopped',
        previewUrl: null,
        previewPid: null,
      },
    });
  }

  async get(runId: string) {
    const run = await this.prisma.run.findUnique({
      where: { id: runId },
      select: {
        previewStatus: true,
        previewUrl: true,
        previewPort: true,
        previewOutput: true,
      },
    });
    if (!run) throw new NotFoundException('Run not found');
    return run;
  }

  private logPath(runId: string) {
    return join(tmpdir(), `gantry-preview-${runId}.log`);
  }

  private kill(pid: number) {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        // Already gone.
      }
    }
  }
}

async function freePort(start: number) {
  for (let port = start; port < start + 100; port++) {
    const free = await new Promise<boolean>((resolvePromise) => {
      const server = createServer();
      server.once('error', () => resolvePromise(false));
      server.listen(port, '127.0.0.1', () =>
        server.close(() => resolvePromise(true)),
      );
    });
    if (free) return port;
  }
  throw new BadRequestException('No free preview port found');
}

async function waitFor(url: string, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(1000),
      });
      if (response.status < 500) return true;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 500));
  }
  return false;
}
