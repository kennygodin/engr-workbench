import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WorkspacesService } from './workspaces.service';

const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    [
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@t',
      '-c',
      'commit.gpgsign=false',
      ...args,
    ],
    { cwd, encoding: 'utf8' },
  ).trim();

describe('local repo source', () => {
  const root = mkdtempSync(join(tmpdir(), 'gantry-local-'));
  const source = join(root, 'app');
  git(root, 'init', '-q', '-b', 'main', source);
  writeFileSync(join(source, 'a.txt'), 'one');
  git(source, 'add', '-A');
  git(source, 'commit', '-q', '-m', 'init');
  git(source, 'branch', 'dev');

  const service = new WorkspacesService({
    reposDir: join(root, 'repos'),
    worktreesDir: join(root, 'worktrees'),
  } as never);
  const repo = {
    fullName: 'local/app',
    workingBranch: 'dev',
    sourcePath: source,
    localOnly: true,
  };

  test('inspects branches and the GitHub link', async () => {
    const info = await service.inspectLocal(source);
    expect(info.branches.sort()).toEqual(['dev', 'main']);
    expect(info.currentBranch).toBe('main');
    expect(info.githubFullName).toBeNull();
    git(source, 'remote', 'add', 'origin', 'git@github.com:acme/app.git');
    expect((await service.inspectLocal(source)).githubFullName).toBe(
      'acme/app',
    );
    git(source, 'remote', 'remove', 'origin');
  });

  test('rejects a folder that is not a repo', async () => {
    await expect(service.inspectLocal(root)).rejects.toThrow('not a git');
  });

  test('clones from the folder, then pushes the run branch back', async () => {
    const { path, sha } = await service.syncClone(repo);
    expect(existsSync(join(path, 'a.txt'))).toBe(true);
    expect(sha).toBe(git(source, 'rev-parse', 'dev'));

    const tree = await service.createWorktree(repo, 'abcdef123456');
    writeFileSync(join(tree.path, 'b.txt'), 'two');
    expect(await service.commitAll(tree.path, 'change')).toBe(true);
    const ref = await service.pushAndOpenPr(repo, tree.path, tree.branch, {
      title: 't',
      body: 'b',
    });
    expect(ref).toBe(`local:${source}#${tree.branch}`);
    expect(git(source, 'branch', '--list', tree.branch)).toContain(tree.branch);
    // The user's own checkout is untouched.
    expect(existsSync(join(source, 'b.txt'))).toBe(false);
  });

  test('an edited patch replaces what the maker committed', async () => {
    await service.syncClone(repo);
    const tree = await service.createWorktree(repo, 'fedcba654321');
    writeFileSync(join(tree.path, 'maker.txt'), 'from the maker');
    await service.commitAll(tree.path, 'maker');
    const edited = [
      'diff --git a/a.txt b/a.txt',
      '--- a/a.txt',
      '+++ b/a.txt',
      '@@ -1 +1 @@',
      '-one',
      '\\ No newline at end of file',
      '+edited',
      '\\ No newline at end of file',
      '',
    ].join('\n');
    await service.checkPatch(tree.path, tree.baseSha, edited);
    await expect(
      service.checkPatch(
        tree.path,
        tree.baseSha,
        edited.replace('-one', '-nope'),
      ),
    ).rejects.toThrow();

    await service.replaceWithPatch(tree.path, tree.baseSha, edited, 'edited');
    const { patch } = await service.diff(tree.path, tree.baseSha);
    expect(patch).toContain('+edited');
    expect(patch).not.toContain('maker.txt');
    expect(existsSync(join(tree.path, 'maker.txt'))).toBe(false);
  });

  test('installs once per lockfile and seeds new worktrees from a cache', async () => {
    const make = (name: string) => {
      const dir = join(root, name);
      git(root, 'init', '-q', '-b', 'main', dir);
      writeFileSync(join(dir, 'package.json'), '{"name":"x"}');
      return dir;
    };
    const install =
      'mkdir -p node_modules/dep && echo hi > node_modules/dep/f && echo run >> ../installs.log';
    const log = join(root, 'installs.log');
    const lines: string[] = [];
    const first = make('w1');
    expect(
      (await service.installDeps(first, install, (l) => lines.push(l), 60000))
        .ok,
    ).toBe(true);
    // Same worktree again (a second attempt): no second install.
    await service.installDeps(first, install, (l) => lines.push(l), 60000);
    // A new worktree with the same manifests: restored from the cache, not installed.
    const second = make('w2');
    await service.installDeps(second, install, (l) => lines.push(l), 60000);
    expect(existsSync(join(second, 'node_modules/dep/f'))).toBe(true);
    expect(readFileSync(log, 'utf8').trim().split('\n')).toHaveLength(1);
    expect(lines.some((l) => l.includes('cache'))).toBe(true);
    // A different lockfile state installs again.
    const third = make('w3');
    writeFileSync(join(third, 'package.json'), '{"name":"y"}');
    await service.installDeps(third, install, () => {}, 60000);
    expect(readFileSync(log, 'utf8').trim().split('\n')).toHaveLength(2);
  });
});
