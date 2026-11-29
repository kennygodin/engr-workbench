import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { gantryConfig } from '../../config';
import { exec, execOrThrow, type ExecResult } from '../../common/utils/exec';

type RepoRef = { fullName: string; defaultBranch: string };

const FALLBACK_AUTHOR = [
  '-c',
  'user.name=Gantry',
  '-c',
  'user.email=gantry@localhost',
];

/**
 * Git working copies on this machine: one clone per repo, one worktree per run on a
 * `gantry/*` branch. Agents only ever edit worktrees, never the clone or `main`.
 */
@Injectable()
export class WorkspacesService {
  constructor(
    @Inject(gantryConfig.KEY)
    private readonly config: ConfigType<typeof gantryConfig>,
  ) {}

  repoPath(fullName: string) {
    return join(this.config.reposDir, fullName.replace('/', '__'));
  }

  worktreePath(runId: string) {
    return join(this.config.worktreesDir, runId);
  }

  /**
   * Clones the repo if needed, then resets the clone to the latest default branch. Returns its head commit.
   * Shallow (latest commit of the default branch only): agents need the code, not years of history.
   */
  async syncClone(repo: RepoRef, onLine?: (line: string) => void) {
    const path = this.repoPath(repo.fullName);
    if (!existsSync(join(path, '.git'))) {
      await mkdir(this.config.reposDir, { recursive: true });
      await execOrThrow(
        'gh',
        [
          'repo',
          'clone',
          repo.fullName,
          path,
          '--',
          '--depth',
          '1',
          '--single-branch',
          '--branch',
          repo.defaultBranch,
          '--no-tags',
          '--progress',
        ],
        { onLine: onLine ? throttled(onLine) : undefined },
      );
    }
    await this.git(path, [
      'fetch',
      'origin',
      repo.defaultBranch,
      '--depth',
      '1',
      '--no-tags',
    ]);
    await this.git(path, ['checkout', '-q', repo.defaultBranch]);
    await this.git(path, [
      'reset',
      '-q',
      '--hard',
      `origin/${repo.defaultBranch}`,
    ]);
    return { path, sha: await this.git(path, ['rev-parse', 'HEAD']) };
  }

  /** New branch `gantry/<run>` from the latest default branch, checked out in its own folder. */
  async createWorktree(repo: RepoRef, runId: string) {
    const repoPath = this.repoPath(repo.fullName);
    const path = this.worktreePath(runId);
    const branch = `gantry/${runId.slice(0, 8)}`;
    await mkdir(this.config.worktreesDir, { recursive: true });
    await this.git(repoPath, [
      'fetch',
      'origin',
      repo.defaultBranch,
      '--depth',
      '1',
      '--no-tags',
    ]);
    const baseSha = await this.git(repoPath, [
      'rev-parse',
      `origin/${repo.defaultBranch}`,
    ]);
    if (!existsSync(path)) {
      await this.git(repoPath, [
        'worktree',
        'add',
        '-q',
        '-b',
        branch,
        path,
        baseSha,
      ]);
    }
    return { path, branch, baseSha };
  }

  async removeWorktree(fullName: string, runId: string) {
    const path = this.worktreePath(runId);
    if (!existsSync(path)) return;
    await exec('git', [
      '-C',
      this.repoPath(fullName),
      'worktree',
      'remove',
      '--force',
      path,
    ]);
    await rm(path, { recursive: true, force: true });
  }

  /** Commits everything in the worktree. Returns false when there was nothing to commit. */
  async commitAll(worktree: string, message: string) {
    await this.git(worktree, ['add', '-A']);
    const status = await this.git(worktree, ['status', '--porcelain']);
    if (!status) return false;
    const email = await exec('git', ['-C', worktree, 'config', 'user.email']);
    const identity = email.stdout.trim() ? [] : FALLBACK_AUTHOR;
    await execOrThrow('git', [
      '-C',
      worktree,
      ...identity,
      'commit',
      '-q',
      '-m',
      message,
    ]);
    return true;
  }

  async diff(worktree: string, baseSha: string) {
    const [stat, patch] = await Promise.all([
      this.git(worktree, ['diff', '--stat', baseSha, 'HEAD']),
      this.git(worktree, ['diff', baseSha, 'HEAD']),
    ]);
    return { stat, patch };
  }

  async pushAndOpenPr(
    repo: RepoRef,
    worktree: string,
    branch: string,
    pr: { title: string; body: string },
  ) {
    await this.git(worktree, ['push', '-q', '-u', 'origin', branch]);
    const url = await execOrThrow(
      'gh',
      [
        'pr',
        'create',
        '--repo',
        repo.fullName,
        '--base',
        repo.defaultBranch,
        '--head',
        branch,
        '--title',
        pr.title,
        '--body',
        pr.body,
      ],
      { cwd: worktree },
    );
    return url.split('\n').pop() ?? url;
  }

  /** Runs a project command (install, build, test) from the repo's run config inside a worktree. */
  runShell(
    worktree: string,
    command: string,
    onLine: (line: string) => void,
    timeoutMs: number,
    env: NodeJS.ProcessEnv = {},
  ): Promise<ExecResult> {
    // Local binaries (jest, nest, tsc) resolve the way `npm run` would. Added after the
    // login profile runs so it can't be reset.
    const withBins = `export PATH="$PWD/node_modules/.bin:$PATH"; ${command}`;
    return exec('bash', ['-lc', withBins], {
      cwd: worktree,
      timeoutMs,
      onLine,
      env: { CI: 'true', FORCE_COLOR: '0', ...env },
    });
  }

  private git(cwd: string, args: string[]) {
    return execOrThrow('git', ['-C', cwd, ...args]);
  }
}

/** Git prints clone progress many times a second; pass on at most one line every 2 seconds, plus errors. */
function throttled(onLine: (line: string) => void) {
  let last = 0;
  return (line: string) => {
    const text = line.trim();
    if (!text) return;
    const now = Date.now();
    if (/error|fatal/i.test(text) || now - last >= 2000) {
      last = now;
      onLine(text);
    }
  };
}
