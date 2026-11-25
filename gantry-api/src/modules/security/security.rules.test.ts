import { afterAll, describe, expect, it } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanRepository, scanText } from './security.rules';

const tempDirs: string[] = [];

async function makeRepo() {
  const dir = await mkdtemp(join(tmpdir(), 'gantry-security-'));
  tempDirs.push(dir);
  return dir;
}

afterAll(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true })));
});

describe('scanText', () => {
  it('flags hard-coded secrets with a line number', () => {
    const findings = scanText(
      'config.ts',
      [
        'const key = "AKIA1234567890ABCDEF";',
        'const token = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";',
      ].join('\n'),
    );
    expect(findings.filter((f) => f.category === 'secret')).toHaveLength(2);
    expect(findings.find((f) => f.title.includes('AWS'))?.line).toBe(1);
    expect(findings.every((f) => f.severity === 'critical')).toBe(true);
  });

  it('flags secret literals in .env files only', () => {
    const envLine = 'STRIPE_SECRET_KEY=sk_live_abcdefghijklmnop';
    expect(
      scanText('.env', envLine).some((f) =>
        f.title.includes('environment file'),
      ),
    ).toBe(true);
    expect(scanText('config.ts', envLine)).toHaveLength(0);
  });

  it('ignores obvious placeholder credentials', () => {
    const findings = scanText(
      'sample.ts',
      'const password = "changeme";\nconst apiKey = "your_api_key_here";',
    );
    expect(
      findings.filter((f) => f.title.includes('Hard-coded credential')),
    ).toHaveLength(0);
  });

  it('flags dynamic code and SQL interpolation', () => {
    const findings = scanText(
      'db.ts',
      'eval(userInput);\nquery(`SELECT * FROM users WHERE id = ${id}`);',
    );
    const titles = findings.map((f) => f.title);
    expect(titles.some((title) => title.includes('eval'))).toBe(true);
    expect(titles.some((title) => title.includes('SQL injection'))).toBe(true);
  });
});

describe('scanRepository', () => {
  it('reports manifest and file findings for a small repo', async () => {
    const root = await makeRepo();
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        dependencies: { leftpad: '*', express: '^4.18.0' },
      }),
    );
    await writeFile(join(root, 'index.js'), 'eval(userInput);\n');
    await mkdir(join(root, 'node_modules'), { recursive: true });
    await writeFile(
      join(root, 'node_modules', 'evil.js'),
      'AKIA1234567890ABCDEF',
    );

    const result = await scanRepository(root);
    const categories = new Set(result.findings.map((f) => f.category));
    expect(categories.has('sast')).toBe(true);
    expect(categories.has('dependency')).toBe(true);
    expect(categories.has('config')).toBe(true);
    expect(result.findings.some((f) => f.title.includes('lockfile'))).toBe(
      true,
    );
    expect(result.findings.some((f) => f.title.includes('Unpinned'))).toBe(
      true,
    );
    // node_modules is skipped, so its secret must not appear.
    expect(result.findings.some((f) => f.file?.includes('node_modules'))).toBe(
      false,
    );
    expect(result.summary).toContain('finding');
  });

  it('returns a clean summary for a tidy repo', async () => {
    const root = await makeRepo();
    await writeFile(join(root, '.gitignore'), '.env\nnode_modules\n');
    const result = await scanRepository(root);
    expect(result.findings).toHaveLength(0);
    expect(result.summary).toContain('No findings');
  });
});
