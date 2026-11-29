import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WorkspacesService } from './workspaces.service';

function setup() {
  const dataDir = mkdtempSync(join(tmpdir(), 'gantry-remove-'));
  const service = new WorkspacesService({
    dataDir,
    reposDir: join(dataDir, 'repos'),
    worktreesDir: join(dataDir, 'worktrees'),
  } as never);
  const dir = (...parts: string[]) => {
    const path = join(dataDir, ...parts);
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, 'f.txt'), 'x');
    return path;
  };
  return { dataDir, service, dir };
}

describe('removeRepoFiles', () => {
  test('removes the clone, the run worktrees and a project Gantry created', async () => {
    const { service, dir } = setup();
    const clone = dir('repos', 'acme__app');
    const wt1 = dir('worktrees', 'run-1');
    const wt2 = dir('worktrees', 'run-2');
    const keep = dir('worktrees', 'run-of-another-repo');
    const project = dir('projects', 'app');
    const removed = await service.removeRepoFiles(
      { fullName: 'acme/app', sourcePath: project },
      ['run-1', 'run-2'],
    );
    expect(removed.sort()).toEqual([clone, project, wt1, wt2].sort());
    for (const path of [clone, wt1, wt2, project])
      expect(existsSync(path)).toBe(false);
    expect(existsSync(keep)).toBe(true);
  });

  test("never touches a folder the user added, even though it is the repo's source", async () => {
    const { service, dir, dataDir } = setup();
    dir('repos', 'local__mine');
    const own = join(mkdtempSync(join(tmpdir(), 'gantry-own-')), 'my-app');
    mkdirSync(own, { recursive: true });
    writeFileSync(join(own, 'keep.txt'), 'x');
    await service.removeRepoFiles(
      { fullName: 'local/mine', sourcePath: own },
      [],
    );
    expect(existsSync(own)).toBe(true);
    expect(existsSync(join(dataDir, 'repos', 'local__mine'))).toBe(false);
  });

  test('ignores paths that are missing and never removes a root folder', async () => {
    const { service, dataDir } = setup();
    mkdirSync(join(dataDir, 'worktrees'), { recursive: true });
    // A run id that tries to climb out must not delete anything outside the worktrees folder.
    const removed = await service.removeRepoFiles(
      { fullName: 'acme/none', sourcePath: null },
      ['../..', '', 'missing'],
    );
    expect(removed).toEqual([]);
    expect(existsSync(join(dataDir, 'worktrees'))).toBe(true);
  });
});
