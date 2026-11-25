import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

export type SecurityCategory = 'secret' | 'sast' | 'dependency' | 'config';
export type SecuritySeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type FindingDraft = {
  category: SecurityCategory;
  severity: SecuritySeverity;
  title: string;
  description: string;
  file: string | null;
  line: number | null;
  evidence: string;
  recommendation: string;
};

export type ScanResult = {
  findings: FindingDraft[];
  summary: string;
  filesScanned: number;
};

type ContentRule = Omit<FindingDraft, 'file' | 'line' | 'evidence'> & {
  id: string;
  pattern: RegExp;
  /** When set, the rule only applies to matching file paths. */
  path?: RegExp;
};

const SKIP_DIRS = new Set([
  '.git',
  '.github',
  'node_modules',
  'bower_components',
  'vendor',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.turbo',
  '.cache',
  '.venv',
  '__pycache__',
  'target',
]);

const SKIP_FILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lock',
  'bun.lockb',
]);

const SKIP_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.svg',
  '.ico',
  '.webp',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.pdf',
  '.zip',
  '.gz',
  '.tar',
  '.mp4',
  '.mp3',
  '.lock',
  '.map',
  '.min.js',
  '.min.css',
]);

const MAX_FILE_BYTES = 500 * 1024;
const MAX_FILES = 5000;
const MAX_FINDINGS = 200;

/** Placeholder literal values that are not real credentials. */
const PLACEHOLDER =
  /^(?:changeme|change[_-]?me|your[_-]?.*|example|example[_-]?.*|placeholder|dummy|sample|test|test[_-]?.*|none|null|undefined|todo|fixme|password|secret|api[_-]?key|xxx+|\{\{.*\}\}|<.*>)$/i;

const CONTENT_RULES: ContentRule[] = [
  {
    id: 'aws-access-key',
    category: 'secret',
    severity: 'critical',
    title: 'AWS access key ID in source',
    description:
      'A hard-coded AWS access key ID grants programmatic account access.',
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
    recommendation:
      'Remove the key, rotate it in IAM, and load it from a secret store or environment variable.',
  },
  {
    id: 'private-key',
    category: 'secret',
    severity: 'critical',
    title: 'Private key committed to the repository',
    description: 'A private key in the tree lets anyone impersonate its owner.',
    pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/,
    recommendation:
      'Delete the key, rotate it, and keep keys out of git via .gitignore and a secret manager.',
  },
  {
    id: 'github-token',
    category: 'secret',
    severity: 'critical',
    title: 'GitHub access token in source',
    description:
      'A personal access token or fine-grained token was committed in plain text.',
    pattern: /\bgh[pousr]_[A-Za-z0-9_]{30,}\b/,
    recommendation:
      'Revoke the token immediately and supply it through CI secrets instead of source.',
  },
  {
    id: 'google-api-key',
    category: 'secret',
    severity: 'high',
    title: 'Google API key in source',
    description: 'A Google API key was committed with no restriction visible.',
    pattern: /\bAIza[0-9A-Za-z_-]{35}\b/,
    recommendation:
      'Remove and restrict the key in Google Cloud, then read it from the environment.',
  },
  {
    id: 'slack-token',
    category: 'secret',
    severity: 'high',
    title: 'Slack token in source',
    description: 'A Slack bot or user token was committed in plain text.',
    pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
    recommendation:
      'Revoke the token and pass it in through the deployment environment.',
  },
  {
    id: 'hardcoded-credential',
    category: 'secret',
    severity: 'high',
    title: 'Hard-coded credential assignment',
    description:
      'A credential is assigned as a literal string instead of being read from configuration.',
    pattern:
      /\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|client[_-]?secret|auth[_-]?token)\b\s*[:=]\s*['"]([^'"]{8,})['"]/i,
    recommendation:
      'Read the value from an environment variable or secret manager and rotate it if it was real.',
  },
  {
    id: 'env-secret-literal',
    category: 'secret',
    severity: 'high',
    title: 'Secret literal in an environment file',
    description:
      'An environment file holds a credential value directly instead of receiving it at runtime.',
    pattern:
      /\b[A-Z][A-Z0-9_]*(?:SECRET|KEY|TOKEN|PASSWORD|PASS)\b\s*=\s*([^\s#]{8,})/,
    path: /(^|\/)\.env(?:\.|$)/i,
    recommendation:
      'Keep only variable names in .env.example, inject real values at deploy time and rotate this one if it was used.',
  },
  {
    id: 'eval',
    category: 'sast',
    severity: 'high',
    title: 'Dynamic code execution (eval)',
    description:
      'eval runs arbitrary strings as code and is a common injection sink.',
    pattern: /\beval\s*\(/,
    recommendation:
      'Replace eval with a parser or an explicit lookup; never evaluate untrusted input.',
  },
  {
    id: 'new-function',
    category: 'sast',
    severity: 'high',
    title: 'Dynamic code execution (new Function)',
    description:
      'new Function compiles a string into code, equivalent to eval.',
    pattern: /\bnew\s+Function\s*\(/,
    recommendation:
      'Use a direct function reference or a safe expression parser instead.',
  },
  {
    id: 'sql-interpolation',
    category: 'sast',
    severity: 'high',
    title: 'Possible SQL injection via interpolation',
    description:
      'A SQL call appears to embed a template value directly into the query string.',
    pattern: /\b(?:query|execute|exec|raw)\s*\(\s*[`'"][^`'"]*\$\{/i,
    recommendation:
      'Use parameterised queries / prepared statements and never interpolate values into SQL.',
  },
  {
    id: 'shell-interpolation',
    category: 'sast',
    severity: 'high',
    title: 'Possible command injection via interpolation',
    description:
      'A shell command embeds a template value, which may be attacker-controlled.',
    pattern: /\bexec(?:Sync)?\s*\(\s*[`'"][^`'"]*\$\{/i,
    recommendation:
      'Pass arguments as an array and validate any user-supplied values.',
  },
  {
    id: 'shell-true',
    category: 'sast',
    severity: 'medium',
    title: 'Shell execution enabled',
    description:
      'A child process is started through a shell, widening the injection surface.',
    pattern: /\bshell\s*:\s*true\b/,
    recommendation:
      'Invoke the binary directly with an argument array and drop shell: true.',
  },
  {
    id: 'inner-html',
    category: 'sast',
    severity: 'medium',
    title: 'Raw HTML injection sink',
    description:
      'Markup is assigned to innerHTML (or a framework equivalent) without visible sanitisation.',
    pattern: /\.innerHTML\s*=|dangerouslySetInnerHTML\s*=/,
    recommendation:
      'Use textContent or a sanitiser such as DOMPurify for any untrusted markup.',
  },
  {
    id: 'document-write',
    category: 'sast',
    severity: 'low',
    title: 'document.write usage',
    description:
      'document.write can inject markup and block parsing on modern browsers.',
    pattern: /\bdocument\.write(?:ln)?\s*\(/,
    recommendation:
      'Use DOM APIs (createElement / appendChild) instead of document.write.',
  },
];

const SEVERITY_RANK: Record<SecuritySeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

/** Scan one file's text. Exported so the rules can be unit-tested in isolation. */
export function scanText(file: string, content: string): FindingDraft[] {
  const drafts: FindingDraft[] = [];
  const lines = content.split(/\r?\n/);

  for (const rule of CONTENT_RULES) {
    if (rule.path && !rule.path.test(file)) continue;
    const hit = lines
      .map((line, index) => ({ line, index, match: rule.pattern.exec(line) }))
      .find(({ match }) => {
        if (!match) return false;
        if (
          (rule.id === 'hardcoded-credential' ||
            rule.id === 'env-secret-literal') &&
          match[1]
        ) {
          return !PLACEHOLDER.test(match[1].trim());
        }
        return true;
      });
    if (!hit) continue;
    const lineIndex = hit.index;

    const line = lines[lineIndex].trim();
    drafts.push({
      category: rule.category,
      severity: rule.severity,
      title: rule.title,
      description: rule.description,
      file,
      line: lineIndex + 1,
      evidence: line.length > 240 ? `${line.slice(0, 237)}…` : line,
      recommendation: rule.recommendation,
    });
  }
  return drafts;
}

function shouldSkip(name: string) {
  if (SKIP_DIRS.has(name) || SKIP_FILES.has(name)) return true;
  const lower = name.toLowerCase();
  if (lower.endsWith('.min.js') || lower.endsWith('.min.css')) return true;
  if (name.startsWith('.')) return false;
  const dot = lower.lastIndexOf('.');
  return dot !== -1 && SKIP_EXTENSIONS.has(lower.slice(dot));
}

async function walk(root: string) {
  const found: string[] = [];
  const queue = [root];
  while (queue.length && found.length < MAX_FILES) {
    const dir = queue.shift()!;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!shouldSkip(entry.name)) queue.push(join(dir, entry.name));
      } else if (entry.isFile() && !shouldSkip(entry.name)) {
        found.push(join(dir, entry.name));
      }
    }
  }
  return found;
}

/** Manifest/config checks that need the whole tree rather than one file's text. */
async function checkManifests(root: string): Promise<FindingDraft[]> {
  const drafts: FindingDraft[] = [];
  const packageJsonPath = join(root, 'package.json');
  const hasNode = existsSync(packageJsonPath);
  const lockfiles = [
    'package-lock.json',
    'yarn.lock',
    'pnpm-lock.yaml',
    'bun.lock',
    'bun.lockb',
  ];
  const hasLockfile = lockfiles.some((name) => existsSync(join(root, name)));

  if (hasNode) {
    if (!hasLockfile) {
      drafts.push({
        category: 'dependency',
        severity: 'medium',
        title: 'No dependency lockfile committed',
        description:
          'Without a lockfile, installs can silently pull different (possibly vulnerable) versions.',
        file: 'package.json',
        line: null,
        evidence:
          'package.json is present but no package-lock.json, yarn.lock, pnpm-lock.yaml or bun.lock was found.',
        recommendation:
          'Commit the lockfile generated by your package manager and use a frozen install in CI.',
      });
    }
    try {
      const pkg = JSON.parse(await readFile(packageJsonPath, 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const wildcards = Object.entries({
        ...pkg.dependencies,
        ...pkg.devDependencies,
      }).filter(([, version]) => version === '*' || version === 'latest');
      if (wildcards.length) {
        drafts.push({
          category: 'dependency',
          severity: 'medium',
          title: 'Unpinned dependency versions',
          description:
            'Wildcard or "latest" versions make builds non-reproducible and hard to patch.',
          file: 'package.json',
          line: null,
          evidence: `${wildcards.length} dependency version(s) use * or latest: ${wildcards
            .slice(0, 8)
            .map(([name]) => name)
            .join(', ')}.`,
          recommendation:
            'Pin dependencies to exact versions and enable automated dependency updates.',
        });
      }
    } catch {
      // A malformed package.json is an index concern, not a security finding.
    }
  }

  const gitignorePath = join(root, '.gitignore');
  const gitignore = existsSync(gitignorePath)
    ? await readFile(gitignorePath, 'utf8')
    : null;
  if (gitignore === null) {
    drafts.push({
      category: 'config',
      severity: 'low',
      title: 'No .gitignore',
      description:
        'Without ignore rules, local secrets and build output can be committed by accident.',
      file: null,
      line: null,
      evidence: 'No .gitignore file at the repository root.',
      recommendation:
        'Add a .gitignore covering .env files, credentials, node_modules and build output.',
    });
  } else if (
    existsSync(join(root, '.env')) &&
    !/^\.env(?:\s|$)/m.test(gitignore)
  ) {
    drafts.push({
      category: 'secret',
      severity: 'high',
      title: 'Environment file is not ignored',
      description:
        'A .env file exists in the tree but .gitignore does not exclude it.',
      file: '.env',
      line: null,
      evidence: '.env is present and no .env rule was found in .gitignore.',
      recommendation:
        'Add .env to .gitignore, rotate any values it contains, and commit only a .env.example.',
    });
  }

  if (hasNode && !existsSync(join(root, '.github', 'workflows'))) {
    drafts.push({
      category: 'config',
      severity: 'low',
      title: 'No CI workflow detected',
      description:
        'No GitHub Actions workflow was found to run tests and security checks on every change.',
      file: null,
      line: null,
      evidence: 'No .github/workflows directory at the repository root.',
      recommendation:
        'Add CI that runs install, typecheck, tests and this security scan on each pull request.',
    });
  }

  return drafts;
}

/**
 * Deterministic, read-only static scan of a clone. No AI and no network, so it
 * still works while the free models are rate-limited.
 */
export async function scanRepository(root: string): Promise<ScanResult> {
  const files = await walk(root);
  const drafts: FindingDraft[] = [];

  for (const path of files) {
    let content: string;
    try {
      const file = await readFile(path);
      if (file.length > MAX_FILE_BYTES || file.includes(0)) continue;
      content = file.toString('utf8');
    } catch {
      continue;
    }
    const rel = relative(root, path);
    drafts.push(...scanText(rel, content));
    if (drafts.length >= MAX_FINDINGS) break;
  }

  drafts.push(...(await checkManifests(root)));
  drafts.sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      a.category.localeCompare(b.category) ||
      (a.file ?? '').localeCompare(b.file ?? ''),
  );
  const limited = drafts.slice(0, MAX_FINDINGS);
  const counts = limited.reduce<Record<string, number>>((acc, finding) => {
    acc[finding.severity] = (acc[finding.severity] ?? 0) + 1;
    return acc;
  }, {});
  const summary = limited.length
    ? `${limited.length} finding${limited.length === 1 ? '' : 's'} across ${files.length} files (${[
        'critical',
        'high',
        'medium',
        'low',
        'info',
      ]
        .filter((severity) => counts[severity])
        .map((severity) => `${counts[severity]} ${severity}`)
        .join(', ')}).`
    : `No findings across ${files.length} files scanned.`;

  return { findings: limited, summary, filesScanned: files.length };
}
