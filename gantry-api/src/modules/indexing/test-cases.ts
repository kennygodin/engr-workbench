import { readFile, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve } from 'node:path';
import type { Prisma } from '../../generated/prisma/client';
import { slugify } from '../../common/utils/slug';

export type ExtractedTest = { name: string; description: string };

/** Most test cases kept per module, so a huge suite doesn't flood the catalog. */
const MAX_CASES = 500;
const MAX_FILE_BYTES = 512 * 1024;

const JS = /\.(?:[cm]?[jt]sx?)$/;

/** The title of a test or a group, when the line opens one: describe('x', ...) or it('x', ...). */
const JS_CALL =
  /^(\s*)(describe|context|suite|it|test)(?:\.(?:only|skip|todo|concurrent|each\([^)]*\)))*\(\s*(['"`])((?:\\.|(?!\3).)+)\3/;

function readableName(identifier: string) {
  return identifier
    .replace(/^test_?/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_+/g, ' ')
    .trim();
}

function extractJs(file: string, source: string): ExtractedTest[] {
  const found: ExtractedTest[] = [];
  const groups: { indent: number; title: string }[] = [];
  for (const line of source.split('\n')) {
    const match = JS_CALL.exec(line);
    if (!match) continue;
    const indent = match[1].length;
    while (groups.length && groups[groups.length - 1].indent >= indent)
      groups.pop();
    const title = match[4];
    if (/^(describe|context|suite)$/.test(match[2])) {
      groups.push({ indent, title });
    } else {
      const chain = groups.map((group) => group.title);
      found.push({
        name: title,
        description: [file, ...chain].join(' › '),
      });
    }
  }
  return found;
}

function extractPython(file: string, source: string): ExtractedTest[] {
  const found: ExtractedTest[] = [];
  let klass: string | null = null;
  for (const line of source.split('\n')) {
    const cls = /^class\s+(Test\w*)/.exec(line);
    if (cls) klass = cls[1];
    else if (/^\S/.test(line) && !line.startsWith('@')) klass = null;
    const fn = /^\s*(?:async\s+)?def\s+(test\w*)\s*\(/.exec(line);
    if (fn)
      found.push({
        name: readableName(fn[1]),
        description: [file, klass].filter(Boolean).join(' › '),
      });
  }
  return found;
}

function extractGo(file: string, source: string): ExtractedTest[] {
  return [...source.matchAll(/^func\s+(Test\w+)\s*\(/gm)].map((match) => ({
    name: readableName(match[1]),
    description: file,
  }));
}

/** JUnit, xUnit, NUnit and Rust: an attribute on the line before the method. */
function extractAttributed(file: string, source: string): ExtractedTest[] {
  const found: ExtractedTest[] = [];
  const lines = source.split('\n');
  const attribute =
    /^\s*(?:@Test\b|\[(?:Fact|Test|Theory)\b|#\[(?:tokio::)?test\b)/;
  for (const [index, line] of lines.entries()) {
    if (!attribute.test(line)) continue;
    for (const next of lines.slice(index + 1, index + 5)) {
      const fn = /\b(?:void|fn|Task|fun)\s+(\w+)\s*\(/.exec(next);
      if (fn) {
        found.push({ name: readableName(fn[1]), description: file });
        break;
      }
    }
  }
  return found;
}

/** Test case names read from one test file. Static parsing: no model, no guessing. */
export function extractTestCases(
  file: string,
  source: string,
): ExtractedTest[] {
  const ext = extname(file).toLowerCase();
  if (JS.test(file)) return extractJs(file, source);
  if (ext === '.py') return extractPython(file, source);
  if (ext === '.go') return extractGo(file, source);
  if (['.java', '.kt', '.cs', '.rs'].includes(ext))
    return extractAttributed(file, source);
  return [];
}

/** Reads each listed test file under `root` (never outside it) and extracts its cases. */
export async function readTestCases(
  root: string,
  testFiles: readonly string[],
): Promise<ExtractedTest[]> {
  const all: ExtractedTest[] = [];
  for (const file of testFiles) {
    if (!file || isAbsolute(file)) continue;
    const full = resolve(root, file);
    if (relative(root, full).startsWith('..')) continue;
    try {
      const info = await stat(full);
      if (!info.isFile() || info.size > MAX_FILE_BYTES) continue;
      all.push(...extractTestCases(file, await readFile(full, 'utf8')));
    } catch {
      // The index can name a file that isn't there; skip it.
    }
    if (all.length >= MAX_CASES) break;
  }
  return all.slice(0, MAX_CASES);
}

/**
 * Makes the module's index-sourced test cases match `cases`: new ones are added, ones that
 * still exist keep their id (and recorded results), ones that are gone are removed. Cases a
 * person added by hand are never touched.
 */
export async function syncIndexedTestCases(
  tx: Prisma.TransactionClient,
  moduleId: string,
  cases: readonly ExtractedTest[],
) {
  const existing = await tx.testCase.findMany({
    where: { moduleId },
    select: { id: true, slug: true, source: true },
  });
  const manual = new Set(
    existing.filter((row) => row.source !== 'index').map((row) => row.slug),
  );
  const indexed = new Map(
    existing
      .filter((row) => row.source === 'index')
      .map((row) => [row.slug, row.id]),
  );
  const seen = new Set(manual);
  const keep = new Set<string>();
  let added = 0;
  for (const item of cases) {
    const base = slugify(`${item.description} ${item.name}`) || 'test';
    let slug = base;
    for (let n = 2; seen.has(slug); n++) slug = `${base.slice(0, 54)}-${n}`;
    seen.add(slug);
    keep.add(slug);
    const id = indexed.get(slug);
    if (id) {
      await tx.testCase.update({
        where: { id },
        data: { name: item.name, description: item.description },
      });
    } else {
      await tx.testCase.create({
        data: {
          moduleId,
          slug,
          name: item.name,
          description: item.description,
          source: 'index',
        },
      });
      added += 1;
    }
  }
  const stale = [...indexed]
    .filter(([slug]) => !keep.has(slug))
    .map(([, id]) => id);
  if (stale.length)
    await tx.testCase.deleteMany({ where: { id: { in: stale } } });
  return { total: cases.length, added, removed: stale.length };
}
