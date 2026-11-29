import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { gantryConfig } from '../../config/gantry.config';
import { exec, execOrThrow, type ExecResult } from '../../common/utils/exec';
import { retryTransient } from '../../common/utils/retry';
import { isInside } from '../../common/utils/paths';

type RepoRef = {
  fullName: string;
  workingBranch: string;
  /** Folder the repo was added from; the first clone is made from it. */
  sourcePath?: string | null;
  localOnly?: boolean;
};

export type LocalRepoInfo = {
  root: string;
  /** The checked-out branch, or null when HEAD is detached. */
  currentBranch: string | null;
  branches: string[];
  /** `owner/name` when origin is a GitHub repo. */
  githubFullName: string | null;
};

const FALLBACK_AUTHOR = [
  '-c',
  'user.name=Gantry',
  '-c',
  'user.email=gantry@localhost',
];

const CLONE_TIMEOUT_MS = 10 * 60_000;
const GIT_TIMEOUT_MS = 2 * 60_000;
const PUSH_TIMEOUT_MS = 5 * 60_000;
/** Give up on a connection that moves under 1 KB/s for a minute, instead of hanging. */
const GIT_NETWORK = [
  '-c',
  'http.lowSpeedLimit=1000',
  '-c',
  'http.lowSpeedTime=60',
];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const locks = new Map<string, Promise<unknown>>();

/** Runs tasks for the same key one after another (in this process). */
function withLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve();
  const run = previous.then(task, task);
  const tail = run.catch(() => undefined);
  locks.set(key, tail);
  void tail.then(() => {
    if (locks.get(key) === tail) locks.delete(key);
  });
  return run;
}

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

  /**
   * Deletes everything Gantry keeps on disk for a repo: its clone, the worktree of each run,
   * and a local project Gantry created itself. A folder the user added (`sourcePath` outside
   * Gantry's own projects folder) is never touched. Returns the paths it removed.
   */
  async removeRepoFiles(
    repo: { fullName: string; sourcePath: string | null },
    runIds: readonly string[],
  ) {
    const targets = [
      this.repoPath(repo.fullName),
      ...runIds.map((id) => this.worktreePath(id)),
      ...(repo.sourcePath && isInside(this.projectsDir, repo.sourcePath)
        ? [repo.sourcePath]
        : []),
    ];
    const roots = [
      this.config.reposDir,
      this.config.worktreesDir,
      this.projectsDir,
    ];
    const removed: string[] = [];
    for (const target of targets) {
      // Refuse anything that is not strictly inside one of Gantry's own folders.
      const inside = roots.some(
        (root) => isInside(root, target) && resolve(root) !== resolve(target),
      );
      if (!inside || !existsSync(target)) continue;
      await rm(target, { recursive: true, force: true });
      removed.push(target);
    }
    return removed;
  }

  /** Where new local projects (created from a template without GitHub) are made. */
  get projectsDir() {
    return join(this.config.dataDir, 'projects');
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
    // One git operation at a time per clone: concurrent fetch/reset collide on index.lock.
    return withLock(path, async () => {
      if (!existsSync(join(path, '.git'))) {
        await this.cloneFresh(repo, path, onLine);
      }
      await this.fetchBranch(path, repo.workingBranch);
      await this.git(path, [
        'checkout',
        '-q',
        '-f',
        '-B',
        repo.workingBranch,
        `origin/${repo.workingBranch}`,
      ]);
      await this.git(path, [
        'reset',
        '-q',
        '--hard',
        `origin/${repo.workingBranch}`,
      ]);
      return { path, sha: await this.git(path, ['rev-parse', 'HEAD']) };
    });
  }

  /**
   * Makes sure the clone exists without syncing it. A worktree only needs `origin/<base>`,
   * which `createWorktree` fetches itself, so a full sync (fetch, checkout, reset) first
   * would repeat that work.
   */
  ensureClone(repo: RepoRef, onLine?: (line: string) => void) {
    const path = this.repoPath(repo.fullName);
    return withLock(path, async () => {
      if (!existsSync(join(path, '.git'))) {
        await this.cloneFresh(repo, path, onLine);
      }
      return path;
    });
  }

  /**
   * First clone: partial (blobs download on demand), shallow, into a temp folder that is
   * renamed when done, so a failed clone never leaves a half-made folder behind.
   * Retries twice with backoff; a stalled connection is cut by git's low-speed limit.
   */
  private async cloneFresh(
    repo: RepoRef,
    path: string,
    onLine?: (line: string) => void,
  ) {
    await mkdir(this.config.reposDir, { recursive: true });
    if (repo.sourcePath && existsSync(repo.sourcePath)) {
      await this.cloneFromLocal(repo, path);
      return;
    }
    // A folder with no .git is left over from a failed clone.
    await rm(path, { recursive: true, force: true });
    const temp = `${path}.cloning`;
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) {
        onLine?.(`Clone failed, retrying (${attempt}/2)…`);
        await sleep(attempt * 5000);
      }
      await rm(temp, { recursive: true, force: true });
      try {
        await execOrThrow(
          'git',
          [
            ...GIT_NETWORK,
            'clone',
            '--filter=blob:none',
            '--depth',
            '1',
            '--single-branch',
            '--branch',
            repo.workingBranch,
            '--no-tags',
            '--progress',
            `https://github.com/${repo.fullName}.git`,
            temp,
          ],
          {
            timeoutMs: CLONE_TIMEOUT_MS,
            onLine: onLine ? throttled(onLine) : undefined,
          },
        );
        await rename(temp, path);
        return;
      } catch (error) {
        lastError = error;
      }
    }
    await rm(temp, { recursive: true, force: true });
    throw lastError;
  }

  /**
   * Clones from the user's own folder: no network, seconds. Agents only ever see this
   * copy, never the user's checkout. A GitHub-linked repo gets its origin pointed back at
   * GitHub so fetch and PRs work; a local-only repo keeps the folder as origin so each
   * sync picks up new local commits and the finished branch can be pushed back.
   */
  private async cloneFromLocal(repo: RepoRef, path: string) {
    const temp = `${path}.cloning`;
    await rm(path, { recursive: true, force: true });
    await rm(temp, { recursive: true, force: true });
    try {
      await execOrThrow(
        'git',
        [
          'clone',
          '--local',
          '--single-branch',
          '--branch',
          repo.workingBranch,
          '--no-tags',
          repo.sourcePath as string,
          temp,
        ],
        { timeoutMs: GIT_TIMEOUT_MS },
      );
      if (!repo.localOnly) {
        await this.git(temp, [
          'remote',
          'set-url',
          'origin',
          `https://github.com/${repo.fullName}.git`,
        ]);
      }
      await rename(temp, path);
    } catch (error) {
      await rm(temp, { recursive: true, force: true });
      throw error;
    }
  }

  /** Checks that a folder is a git repo and reads what Gantry needs to add it. Read-only. */
  async inspectLocal(inputPath: string): Promise<LocalRepoInfo> {
    const root = await this.git(inputPath, [
      'rev-parse',
      '--show-toplevel',
    ]).catch(() => {
      throw new Error(`${inputPath} is not a git repository`);
    });
    const refs = await this.git(root, [
      'for-each-ref',
      '--format=%(refname:short)',
      'refs/heads',
    ]);
    const head = await exec('git', [
      '-C',
      root,
      'symbolic-ref',
      '--short',
      '-q',
      'HEAD',
    ]);
    const origin = await exec('git', [
      '-C',
      root,
      'remote',
      'get-url',
      'origin',
    ]);
    const match = /github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      origin.stdout.trim(),
    );
    return {
      root,
      currentBranch: head.code === 0 ? head.stdout.trim() : null,
      branches: refs.split('\n').filter(Boolean),
      githubFullName: match ? `${match[1]}/${match[2]}` : null,
    };
  }

  /**
   * Fetches one branch with an explicit refspec. A plain `fetch origin <branch>` in a
   * single-branch clone only updates FETCH_HEAD, so `origin/<branch>` would not exist.
   */
  private fetchBranch(path: string, branch: string) {
    return this.git(path, [
      'fetch',
      'origin',
      `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
      '--depth',
      '1',
      '--no-tags',
    ]);
  }

  /** New branch `gantry/<run>` from the latest `baseBranch` (default: the working branch), in its own folder. */
  async createWorktree(
    repo: RepoRef,
    runId: string,
    baseBranch?: string | null,
  ) {
    const repoPath = this.repoPath(repo.fullName);
    const path = this.worktreePath(runId);
    const branch = `gantry/${runId.slice(0, 8)}`;
    await mkdir(this.config.worktreesDir, { recursive: true });
    return withLock(repoPath, () =>
      this.addWorktree(
        baseBranch || repo.workingBranch,
        repoPath,
        path,
        branch,
      ),
    );
  }

  private async addWorktree(
    base: string,
    repoPath: string,
    path: string,
    branch: string,
  ) {
    await this.fetchBranch(repoPath, base);
    const baseSha = await this.git(repoPath, ['rev-parse', `origin/${base}`]);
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
    await withLock(this.repoPath(fullName), () =>
      exec('git', [
        '-C',
        this.repoPath(fullName),
        'worktree',
        'remove',
        '--force',
        path,
      ]),
    );
    await rm(path, { recursive: true, force: true });
    // The run branch lives on (on the remote, if it was pushed); the local ref is just clutter.
    await withLock(this.repoPath(fullName), () =>
      exec('git', [
        '-C',
        this.repoPath(fullName),
        'branch',
        '-D',
        `gantry/${runId.slice(0, 8)}`,
      ]),
    );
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

  /**
   * Checks that a patch applies cleanly on top of `baseSha`, using a throwaway index so
   * the worktree is not touched.
   */
  async checkPatch(worktree: string, baseSha: string, patch: string) {
    const dir = await mkdtemp(join(tmpdir(), 'gantry-patch-'));
    try {
      const file = join(dir, 'change.patch');
      await writeFile(file, withFinalNewline(patch));
      const env = { GIT_INDEX_FILE: join(dir, 'index') };
      await execOrThrow('git', ['-C', worktree, 'read-tree', baseSha], { env });
      await execOrThrow(
        'git',
        ['-C', worktree, 'apply', '--cached', '--check', file],
        { env },
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /**
   * Makes the worktree branch hold exactly `baseSha` + `patch` as one commit, so what a
   * person approved (possibly after editing) is what gets pushed.
   */
  async replaceWithPatch(
    worktree: string,
    baseSha: string,
    patch: string,
    message: string,
  ) {
    const dir = await mkdtemp(join(tmpdir(), 'gantry-patch-'));
    try {
      const file = join(dir, 'change.patch');
      await writeFile(file, withFinalNewline(patch));
      await this.git(worktree, ['reset', '-q', '--hard', baseSha]);
      await this.git(worktree, ['clean', '-fdq']);
      await this.git(worktree, [
        'apply',
        '--index',
        '--whitespace=nowarn',
        file,
      ]);
      return await this.commitAll(worktree, message);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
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
    baseBranch?: string | null,
  ) {
    await retryTransient(() =>
      this.git(
        worktree,
        ['push', '-q', '-u', 'origin', branch],
        PUSH_TIMEOUT_MS,
      ),
    );
    // Local-only: origin is the user's folder, so the branch is now ready there.
    if (repo.localOnly) return `local:${repo.sourcePath}#${branch}`;
    const findOpen = () =>
      retryTransient(() =>
        execOrThrow(
          'gh',
          [
            'pr',
            'list',
            '--repo',
            repo.fullName,
            '--head',
            branch,
            '--state',
            'open',
            '--json',
            'url',
            '--jq',
            '.[0].url // empty',
          ],
          { cwd: worktree, timeoutMs: GIT_TIMEOUT_MS },
        ),
      ).catch(() => '');
    // A retry after a half-finished attempt: the PR may already exist.
    const existing = await findOpen();
    if (existing) return existing;
    const url = await retryTransient(async () => {
      try {
        return await execOrThrow(
          'gh',
          [
            'pr',
            'create',
            '--repo',
            repo.fullName,
            '--base',
            baseBranch || repo.workingBranch,
            '--head',
            branch,
            '--title',
            pr.title,
            '--body',
            pr.body,
          ],
          { cwd: worktree, timeoutMs: GIT_TIMEOUT_MS },
        );
      } catch (error) {
        // A create that timed out on GitHub's side may still have made the PR.
        const made = await findOpen();
        if (made) return made;
        throw error;
      }
    });
    return url.split('\n').pop() ?? url;
  }

  /**
   * Installs dependencies at most once per lockfile state:
   *  - the worktree remembers the manifest hash it installed for and skips a repeat install
   *    (verify runs once per attempt);
   *  - a new worktree with the same manifests is seeded from a cached node_modules (a
   *    copy-on-write clone where the filesystem has one) instead of a full install.
   */
  async installDeps(
    worktree: string,
    command: string,
    onLine: (line: string) => void,
    timeoutMs: number,
  ): Promise<{ ok: boolean; output: string }> {
    const key = manifestKey(worktree, command);
    const marker = join(
      await this.git(worktree, ['rev-parse', '--absolute-git-dir']),
      'gantry-install-key',
    );
    if (
      key &&
      readMarker(marker) === key &&
      existsSync(join(worktree, 'node_modules'))
    ) {
      onLine(
        'Dependencies already installed for this lockfile; skipping install',
      );
      return { ok: true, output: '' };
    }
    const cached = key ? join(this.depsCacheDir(), key) : null;
    const modules = join(worktree, 'node_modules');
    if (cached && existsSync(cached) && !existsSync(modules)) {
      onLine('Restoring dependencies from cache');
      const copy = await cloneDir(join(cached, 'node_modules'), modules);
      if (copy) {
        await writeFile(marker, key as string);
        return { ok: true, output: '' };
      }
      await rm(modules, { recursive: true, force: true });
    }
    onLine(`$ ${command}`);
    const install = await this.runShell(worktree, command, onLine, timeoutMs);
    const output = install.stdout + install.stderr;
    if (install.code !== 0) return { ok: false, output };
    if (key) await writeFile(marker, key);
    if (cached && existsSync(modules) && !existsSync(cached)) {
      // Best effort: a failed cache write must not fail the run.
      await mkdir(cached, { recursive: true });
      if (!(await cloneDir(modules, join(cached, 'node_modules'))))
        await rm(cached, { recursive: true, force: true });
      else this.pruneDepsCache(5);
    }
    return { ok: true, output };
  }

  private depsCacheDir() {
    return join(dirname(this.config.reposDir), 'cache', 'deps');
  }

  /** Keeps the newest `keep` cache entries. */
  private pruneDepsCache(keep: number) {
    const dir = this.depsCacheDir();
    const entries = readdirSync(dir)
      .map((name) => ({ name, time: statSync(join(dir, name)).mtimeMs }))
      .sort((a, b) => b.time - a.time)
      .slice(keep);
    for (const entry of entries)
      void rm(join(dir, entry.name), { recursive: true, force: true });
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

  private git(cwd: string, args: string[], timeoutMs = GIT_TIMEOUT_MS) {
    return execOrThrow('git', [...GIT_NETWORK, '-C', cwd, ...args], {
      timeoutMs,
    });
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

function withFinalNewline(text: string) {
  return text.endsWith('\n') ? text : `${text}\n`;
}

const MANIFESTS = [
  'package.json',
  'package-lock.json',
  'bun.lock',
  'bun.lockb',
  'pnpm-lock.yaml',
  'yarn.lock',
];

/** Hash of the install command and the root manifests, or null when there are none to key on. */
export function manifestKey(worktree: string, command: string) {
  const hash = createHash('sha256').update(command);
  let found = false;
  for (const name of MANIFESTS) {
    const file = join(worktree, name);
    if (!existsSync(file)) continue;
    found = true;
    hash.update(`\0${name}\0`).update(readFileSync(file));
  }
  return found ? hash.digest('hex').slice(0, 32) : null;
}

function readMarker(path: string) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

/** Copy a folder, as a copy-on-write clone where supported. False if the copy failed. */
async function cloneDir(from: string, to: string) {
  const flags =
    process.platform === 'darwin' ? ['-cR'] : ['-R', '--reflink=auto'];
  let result = await exec('cp', [...flags, from, to]);
  if (result.code !== 0) result = await exec('cp', ['-R', from, to]);
  return result.code === 0;
}
