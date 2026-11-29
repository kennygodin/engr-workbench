import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { exec } from '../../common/utils/exec';

const MAX_TREE_LINES = 150;
const MAX_MANIFEST_CHARS = 1500;
const MAX_TOTAL_CHARS = 14_000;

const MANIFESTS = [
  'package.json',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'go.mod',
  'Cargo.toml',
  'pyproject.toml',
  'requirements.txt',
  'composer.json',
  'Gemfile',
];

const SKIP = /(^|\/)(node_modules|dist|build|vendor|\.git|\.next|coverage)\//;

/**
 * A compact map of the repo for the index prompt, so the agent starts from the layout
 * instead of spending its first dozen turns listing folders: the file tree collapsed to
 * directories with file counts, plus the root manifests.
 */
export async function repoOverview(root: string): Promise<string> {
  const listed = await exec('git', ['-C', root, 'ls-files']);
  const files = listed.stdout
    .split('\n')
    .filter((file) => file && !SKIP.test(file));
  return cap(
    [
      `Files tracked: ${files.length}`,
      '',
      'Layout:',
      tree(files),
      manifests(root, files),
    ]
      .filter(Boolean)
      .join('\n'),
    MAX_TOTAL_CHARS,
  );
}

/** Directories (up to three levels) with file counts, biggest first within the line budget. */
export function tree(files: string[]): string {
  const counts = new Map<string, number>();
  for (const file of files) {
    const parts = file.split('/');
    parts.pop();
    for (let depth = 1; depth <= Math.min(parts.length, 3); depth++) {
      const dir = parts.slice(0, depth).join('/');
      counts.set(dir, (counts.get(dir) ?? 0) + 1);
    }
  }
  const rootFiles = files.filter((file) => !file.includes('/'));
  const dirs = [...counts.entries()]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .slice(0, MAX_TREE_LINES)
    .map(
      ([dir, n]) =>
        `${'  '.repeat(dir.split('/').length - 1)}${dir.split('/').pop()}/ (${n})`,
    );
  const top = rootFiles.length
    ? [`Root files: ${rootFiles.slice(0, 40).join(', ')}`]
    : [];
  return [...dirs, ...top].join('\n');
}

function manifests(root: string, files: string[]): string {
  const out: string[] = [];
  // Root and one level down (monorepos keep apps/services there).
  const found = files.filter((file) => {
    const parts = file.split('/');
    return MANIFESTS.includes(parts.at(-1) ?? '') && parts.length <= 3;
  });
  for (const file of found.slice(0, 8)) {
    try {
      const text = readFileSync(join(root, file), 'utf8');
      out.push(
        `--- ${file}\n${file.endsWith('package.json') ? packageSummary(text) : cap(text, MAX_MANIFEST_CHARS)}`,
      );
    } catch {
      // unreadable file: skip it
    }
  }
  return out.length ? `\nManifests:\n${out.join('\n')}` : '';
}

/** name, scripts and dependency names; versions and the rest of package.json are noise here. */
function packageSummary(text: string): string {
  try {
    const pkg = JSON.parse(text) as Record<string, unknown>;
    const keys = (value: unknown) =>
      value && typeof value === 'object' ? Object.keys(value) : [];
    return cap(
      JSON.stringify(
        {
          name: pkg.name,
          scripts: pkg.scripts,
          dependencies: keys(pkg.dependencies),
          devDependencies: keys(pkg.devDependencies),
          workspaces: pkg.workspaces,
        },
        null,
        1,
      ),
      MAX_MANIFEST_CHARS,
    );
  } catch {
    return cap(text, MAX_MANIFEST_CHARS);
  }
}

function cap(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max)}\n…(truncated)` : text;
}
