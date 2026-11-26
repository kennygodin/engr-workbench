import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditRepository } from './audit.rules';
import { AUDIT_CHECKS } from './audit.prompts';

let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'gantry-audit-'));
  await mkdir(join(root, 'src'), { recursive: true });
  await mkdir(join(root, '.github', 'workflows'), { recursive: true });
  await writeFile(
    join(root, 'README.md'),
    '# Tiny repo\n\nA small fixture for the audit engine. ' +
      'Details. '.repeat(40) +
      '\n\nDeployment uses a staged rollout; see SECURITY.md for reporting.',
  );
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({
      name: 'tiny-repo',
      version: '1.0.0',
      scripts: {
        build: 'tsc -p tsconfig.json',
        test: 'bun test',
        lint: 'eslint src',
      },
      dependencies: { zod: '^4.0.0' },
    }),
  );
  await writeFile(join(root, 'package-lock.json'), '{}');
  await writeFile(join(root, 'eslint.config.js'), 'export default [];');
  await writeFile(
    join(root, 'SECURITY.md'),
    'Report issues to security@example.com.',
  );
  await writeFile(join(root, 'CHANGELOG.md'), '## 1.0.0\n- Initial release');
  await writeFile(
    join(root, '.github', 'workflows', 'ci.yml'),
    'name: CI\non: push\njobs: test:\n  runs-on: ubuntu-latest',
  );
  await writeFile(
    join(root, 'src', 'index.ts'),
    '/** Public entry point. */\nexport function run(input: string): string {\n  try {\n    return z.object({}).parse(input);\n  } catch (error) {\n    console.error(error);\n    throw error;\n  }\n}\n',
  );
  await writeFile(join(root, 'src', 'index.test.ts'), 'test("run", () => {});');
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('auditRepository', () => {
  it('returns exactly the 22 readiness checks in dashboard order', async () => {
    const result = await auditRepository(root, { fullName: 'acme/tiny-repo' });
    expect(result.items).toHaveLength(22);
    expect(result.items.map((item) => item.title)).toEqual([...AUDIT_CHECKS]);
    expect(
      result.items.every((item) => item.score >= 0 && item.score <= 100),
    ).toBe(true);
    expect(
      result.items.every(
        (item) => item.status === 'good' || item.recommendation.length > 0,
      ),
    ).toBe(true);
    expect(
      result.items.every(
        (item) => item.status !== 'good' || item.recommendation === '',
      ),
    ).toBe(true);
    expect(result.summary).toContain('22 checks');
  });

  it('recognises README, lockfile, CI and tests', async () => {
    const result = await auditRepository(root, { fullName: 'acme/tiny-repo' });
    const byTitle = new Map(result.items.map((item) => [item.title, item]));
    // Lowercase lookup keys must never be used as filesystem paths: on Linux
    // `README.md` cannot be read as `readme.md` (macOS hides this bug).
    expect(byTitle.get('README present and accurate')?.evidence).toContain(
      'README.md present',
    );
    expect(byTitle.get('README present and accurate')?.status).toBe('good');
    expect(byTitle.get('Dependency lockfile committed')?.status).toBe('good');
    expect(byTitle.get('CI pipeline configured')?.status).toBe('good');
    expect(byTitle.get('Tests exist and run')?.status).toBe('good');
    expect(byTitle.get('Lint configured and passing')?.status).toBe('good');
    expect(byTitle.get('No hard-coded secrets')?.status).toBe('good');
  });

  it('flags a secret literal when one is added', async () => {
    await writeFile(
      join(root, '.env'),
      'STRIPE_SECRET_KEY=sk_live_abcdefghijklmnop\n',
    );
    const result = await auditRepository(root, { fullName: 'acme/tiny-repo' });
    const secrets = result.items.find(
      (item) => item.title === 'No hard-coded secrets',
    );
    expect(secrets?.status).toBe('critical');
    expect(secrets?.recommendation).toContain('rotate');
  });

  it('scores a repo with no README as critical', async () => {
    const bare = await mkdtemp(join(tmpdir(), 'gantry-audit-bare-'));
    try {
      const result = await auditRepository(bare, { fullName: 'acme/empty' });
      expect(result.items).toHaveLength(22);
      expect(result.items[0].status).toBe('critical');
      expect(result.items[0].evidence).toContain('No README');
    } finally {
      await rm(bare, { recursive: true, force: true });
    }
  });
});
