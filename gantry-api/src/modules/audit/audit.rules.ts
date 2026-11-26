import { stat } from 'node:fs/promises';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { scanRepository } from '../security/security.rules';
import { AUDIT_CHECKS } from './audit.prompts';

export type AuditStatus = 'good' | 'warning' | 'critical' | 'unknown';

export type AuditContext = {
  fullName: string;
  buildCommand?: string | null;
  testCommand?: string | null;
  healthCheckUrl?: string | null;
  healthCheckCommand?: string | null;
  deployCommand?: string | null;
};

export type AuditRow = {
  title: string;
  status: AuditStatus;
  score: number;
  evidence: string;
  recommendation: string;
};

export type AuditResult = {
  summary: string;
  items: AuditRow[];
  filesScanned: number;
};

const SKIP_DIRS = new Set([
  '.git',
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
  'bin',
  'obj',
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
  '.pdf',
  '.zip',
  '.gz',
  '.tar',
  '.mp4',
  '.mp3',
  'bun.lockb',
]);

const TEXT_EXTENSIONS =
  /\.(?:md|txt|rst|json|ya?ml|toml|ini|env|ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|kt|cs|php|swift|scala|sh|html|css|scss|vue|svelte|sql|graphql|proto)$/i;
const SOURCE_EXTENSIONS =
  /\.(?:ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|kt|cs|php|swift|scala|vue|svelte)$/i;
const TEST_PATH =
  /(?:^|\/)(?:tests?|__tests__|spec)(?:\/|$)|(?:^|\/)[^/]*\.(?:test|spec)\./i;

const MAX_FILES = 2500;
const MAX_TEXT_FILES = 700;
const MAX_FILE_BYTES = 300 * 1024;

type Tree = {
  paths: string[];
  texts: Map<string, string>;
  rootNames: Set<string>;
};

/** Case-insensitive key used for matching; never used as a filesystem path. */
function normalized(root: string, path: string) {
  return relative(root, path).split(sep).join('/').toLowerCase();
}

function shouldSkip(name: string) {
  if (SKIP_DIRS.has(name)) return true;
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot !== -1 && SKIP_EXTENSIONS.has(lower.slice(dot));
}

async function collect(root: string): Promise<Tree> {
  const paths: string[] = [];
  /** Lowercase lookup key -> real relative path; case-sensitive filesystems need the latter. */
  const actualPaths = new Map<string, string>();
  const queue = [root];
  while (queue.length && paths.length < MAX_FILES) {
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
        const absolute = join(dir, entry.name);
        const path = normalized(root, absolute);
        paths.push(path);
        actualPaths.set(path, relative(root, absolute).split(sep).join('/'));
      }
    }
  }

  const texts = new Map<string, string>();
  for (const path of paths) {
    if (texts.size >= MAX_TEXT_FILES || !TEXT_EXTENSIONS.test(path)) continue;
    const actual = actualPaths.get(path)!;
    try {
      const info = await stat(join(root, actual));
      if (info.size > MAX_FILE_BYTES) continue;
      texts.set(path, await readFile(join(root, actual), 'utf8'));
    } catch {
      // Unreadable files are simply not evidence.
    }
  }

  return {
    paths,
    texts,
    rootNames: new Set(paths.filter((path) => !path.includes('/'))),
  };
}

function count(text: string, pattern: RegExp) {
  return text.match(pattern)?.length ?? 0;
}

function clip(text: string, max = 240) {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function pickText(tree: Tree, names: string[]) {
  for (const name of names) {
    const content = tree.texts.get(name.toLowerCase());
    if (content) return { name, content };
  }
  return null;
}

function markedText(tree: Tree, pattern: RegExp) {
  return [...tree.texts.entries()]
    .filter(([path]) => pattern.test(path))
    .map(([, content]) => content)
    .join('\n');
}

function packageScripts(tree: Tree): Record<string, string> {
  const raw = tree.texts.get('package.json');
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as { scripts?: Record<string, string> };
    return parsed.scripts ?? {};
  } catch {
    return {};
  }
}

function packageDeps(tree: Tree): string[] {
  const raw = tree.texts.get('package.json');
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    return Object.keys({
      ...parsed.dependencies,
      ...parsed.devDependencies,
    }).map((name) => name.toLowerCase());
  } catch {
    return [];
  }
}

/**
 * Deterministic, read-only readiness audit. Produces one row per AUDIT_CHECKS entry,
 * in order, with concrete evidence and a recommendation for every non-good row.
 * No AI, no network and no commands are run, so it works under free-model limits.
 */
export async function auditRepository(
  root: string,
  context: AuditContext,
): Promise<AuditResult> {
  const tree = await collect(root);
  const items: AuditRow[] = [];
  const add = (
    index: number,
    status: AuditStatus,
    score: number,
    evidence: string,
    recommendation: string,
  ) => {
    items.push({
      title: AUDIT_CHECKS[index],
      status,
      score,
      evidence: clip(evidence),
      recommendation: status === 'good' ? '' : clip(recommendation, 300),
    });
  };

  const allText = [...tree.texts.values()].join('\n');
  const docsText = markedText(
    tree,
    /(?:^|\/)(?:readme|docs?|contributing|changelog|security|deployment|architecture)[^/]*\.(?:md|txt|rst)$|\.md$/i,
  );
  const sourcePaths = tree.paths.filter(
    (path) => SOURCE_EXTENSIONS.test(path) && !TEST_PATH.test(path),
  );
  const sourceText = [...tree.texts.entries()]
    .filter(([path]) => SOURCE_EXTENSIONS.test(path))
    .map(([, content]) => content)
    .join('\n');
  const testPaths = tree.paths.filter((path) => TEST_PATH.test(path));
  const scripts = packageScripts(tree);
  const deps = packageDeps(tree);
  const hasManifest =
    tree.rootNames.has('package.json') ||
    tree.rootNames.has('pyproject.toml') ||
    tree.rootNames.has('cargo.toml') ||
    tree.rootNames.has('go.mod') ||
    tree.rootNames.has('gemfile');

  // 1. README present and accurate.
  const readme = pickText(tree, [
    'README.md',
    'README',
    'README.rst',
    'README.txt',
  ]);
  if (!readme)
    add(
      0,
      'critical',
      0,
      'No README at the repository root.',
      'Add a README covering setup, usage and architecture.',
    );
  else if (readme.content.length < 200)
    add(
      0,
      'warning',
      45,
      `${readme.name} is only ${readme.content.length} characters.`,
      'Expand the README with setup steps, usage and key decisions.',
    );
  else
    add(
      0,
      'good',
      100,
      `${readme.name} present (${readme.content.length} characters).`,
      '',
    );

  // 2. Build or typecheck command configured.
  const buildScript = ['build', 'typecheck', 'compile', 'check'].find(
    (name) => scripts[name],
  );
  const buildSource = context.buildCommand
    ? 'repo buildCommand'
    : buildScript
      ? `npm script "${buildScript}"`
      : tree.rootNames.has('makefile')
        ? 'Makefile'
        : tree.rootNames.has('tsconfig.json')
          ? 'tsconfig.json'
          : null;
  if (buildSource)
    add(1, 'good', 100, `Build/typecheck configured via ${buildSource}.`, '');
  else
    add(
      1,
      'critical',
      10,
      'No build command, build script or typecheck config found.',
      'Add a build or typecheck command to the repo run config and CI.',
    );

  // 3. Tests exist and run.
  const hasTestCommand = Boolean(context.testCommand || scripts.test);
  if (testPaths.length && hasTestCommand)
    add(
      2,
      'good',
      100,
      `${testPaths.length} test file(s) and a test command configured.`,
      '',
    );
  else if (testPaths.length || hasTestCommand)
    add(
      2,
      'warning',
      50,
      testPaths.length
        ? `${testPaths.length} test file(s) found but no test command configured.`
        : 'A test command is configured but no test files were found.',
      'Add a runnable test command and keep tests for the main flow in the repo.',
    );
  else
    add(
      2,
      'critical',
      0,
      'No test files and no test command found.',
      'Add tests for the main path and a test command that CI can run.',
    );

  // 4. Lint configured and passing.
  const lintConfig = tree.paths.find((path) =>
    /(?:^|\/)(?:\.eslintrc|eslint\.config|biome\.json|biome\.jsonc|\.prettierrc|prettier\.config|ruff\.toml|\.golangci)/i.test(
      path,
    ),
  );
  const lintScript = ['lint', 'format:check', 'check'].find(
    (name) => scripts[name],
  );
  if (lintConfig && lintScript)
    add(
      3,
      'good',
      95,
      `${lintConfig} and script "${lintScript}" found; lint was not executed.`,
      '',
    );
  else if (lintConfig || lintScript)
    add(
      3,
      'warning',
      55,
      lintConfig
        ? `${lintConfig} found but no lint script.`
        : 'Lint script found but no config file.',
      'Wire the linter into a script and run it in CI.',
    );
  else
    add(
      3,
      'critical',
      10,
      'No lint config or lint script found.',
      'Add a linter with a script and enforce it in CI.',
    );

  // 5. CI pipeline configured.
  const ciFiles = tree.paths.filter((path) =>
    /\.github\/workflows\/[^/]+\.ya?ml$|\.gitlab-ci\.ya?ml$|jenkinsfile$|\.circleci\/config\.ya?ml$|azure-pipelines\.ya?ml$|bitbucket-pipelines\.ya?ml$/i.test(
      path,
    ),
  );
  if (ciFiles.length)
    add(
      4,
      'good',
      100,
      `CI config found: ${ciFiles.slice(0, 3).join(', ')}.`,
      '',
    );
  else
    add(
      4,
      'critical',
      5,
      'No CI workflow found.',
      'Add a CI workflow that installs, builds and tests on every push.',
    );

  // 6. Security policy documented.
  const securityDoc = pickText(tree, [
    'SECURITY.md',
    'SECURITY_POLICY.md',
    '.github/SECURITY.md',
    'docs/security.md',
  ]);
  if (securityDoc)
    add(
      5,
      'good',
      100,
      `${securityDoc.name} documents the security policy.`,
      '',
    );
  else if (/security policy|report a vulnerability|disclosure/i.test(docsText))
    add(
      5,
      'warning',
      55,
      'Security reporting is mentioned in the docs but has no dedicated policy file.',
      'Add a SECURITY.md with supported versions and a disclosure contact.',
    );
  else
    add(
      5,
      'critical',
      10,
      'No security policy or disclosure guidance found.',
      'Add SECURITY.md describing supported versions and how to report issues.',
    );

  // 7. Dependency lockfile committed.
  const lockfiles = [
    'package-lock.json',
    'yarn.lock',
    'pnpm-lock.yaml',
    'bun.lock',
    'bun.lockb',
    'cargo.lock',
    'go.sum',
    'gemfile.lock',
    'poetry.lock',
    'uv.lock',
    'composer.lock',
  ];
  const lockfile = lockfiles.find((name) => tree.rootNames.has(name));
  if (lockfile) add(6, 'good', 100, `Lockfile committed: ${lockfile}.`, '');
  else if (hasManifest)
    add(
      6,
      'critical',
      5,
      'A package manifest is present but no lockfile was found.',
      'Commit the lockfile and use a frozen install in CI.',
    );
  else
    add(
      6,
      'unknown',
      50,
      'No dependency manifest or lockfile detected.',
      'If this repo has dependencies, commit a manifest and its lockfile.',
    );

  // 8. No hard-coded secrets (same deterministic scanner as the Security page).
  const scan = await scanRepository(root);
  const secrets = scan.findings.filter(
    (finding) => finding.category === 'secret',
  );
  if (!secrets.length)
    add(
      7,
      'good',
      100,
      `Scanned ${scan.filesScanned} files; no secret patterns found.`,
      '',
    );
  else
    add(
      7,
      'critical',
      Math.max(0, 100 - secrets.length * 20),
      `${secrets.length} secret-like value(s) found, e.g. ${secrets
        .slice(0, 3)
        .map((finding) => `${finding.file ?? 'repo'}: ${finding.title}`)
        .join('; ')}.`,
      'Move credentials to environment variables, rotate any leaked values and add secret scanning to CI.',
    );

  // 9. Public functions documented.
  const exportsCount = count(
    sourceText,
    /\bexport\s+(?:async\s+)?(?:function|class|const|interface|type|enum)\b/g,
  );
  const docCount = count(sourceText, /\/\*\*[\s\S]*?\*\//g);
  if (!exportsCount)
    add(
      8,
      'unknown',
      50,
      `No exported declarations found in ${sourcePaths.length} source file(s).`,
      'Document exported functions and types where the language supports it.',
    );
  else {
    const ratio = docCount / exportsCount;
    const status: AuditStatus =
      ratio >= 0.5 ? 'good' : ratio >= 0.1 ? 'warning' : 'critical';
    add(
      8,
      status,
      status === 'good' ? 100 : status === 'warning' ? 55 : 15,
      `${docCount} doc comment(s) for ${exportsCount} exported declaration(s).`,
      'Add short JSDoc comments to exported functions and classes.',
    );
  }

  // 10. Error handling and logging in place.
  const catches = count(allText, /\bcatch\s*(?:\(|\{)/g);
  const logs = count(
    allText,
    /(?:console\.(?:log|error|warn)|logger\.|this\.logger\.)/g,
  );
  if (catches && logs)
    add(
      9,
      'good',
      95,
      `${catches} catch block(s) and ${logs} logging call(s) found.`,
      '',
    );
  else if (catches || logs)
    add(
      9,
      'warning',
      55,
      catches
        ? `${catches} catch block(s) found but no logging calls.`
        : `${logs} logging call(s) found but no catch blocks.`,
      'Handle failures explicitly and emit structured logs at the boundary.',
    );
  else
    add(
      9,
      'critical',
      10,
      'No catch blocks or logging calls found.',
      'Add error handling and structured logging for failures.',
    );

  // 11. Health or diagnostics documented.
  const healthDoc = /health check|diagnostic|\/health|healthcheck/i.test(
    docsText,
  );
  const healthConfig = Boolean(
    context.healthCheckUrl || context.healthCheckCommand,
  );
  const healthFile = tree.paths.some((path) =>
    /(?:^|\/)health[^/]*\.(?:ts|js|py|go|java)$/i.test(path),
  );
  if (healthConfig || healthDoc || healthFile)
    add(
      10,
      'good',
      100,
      healthConfig
        ? 'A health check URL or command is configured in Gantry.'
        : 'Health or diagnostics are documented in the repo.',
      '',
    );
  else
    add(
      10,
      'warning',
      45,
      'No health check configuration or diagnostics documentation found.',
      'Document a health endpoint or set a health check URL/command in Gantry.',
    );

  // 12. Test coverage of the main path.
  const sourceCount = sourcePaths.length;
  const coverageRatio = sourceCount ? testPaths.length / sourceCount : 0;
  const coverageStatus: AuditStatus =
    coverageRatio >= 0.3
      ? 'good'
      : coverageRatio >= 0.1
        ? 'warning'
        : 'critical';
  add(
    11,
    coverageStatus,
    coverageStatus === 'good' ? 95 : coverageStatus === 'warning' ? 55 : 10,
    `${testPaths.length} test file(s) for ${sourceCount} source file(s) (${Math.round(coverageRatio * 100)}% file ratio).`,
    'Add tests covering the main user path and critical branches.',
  );

  // 13. Change pipeline integration documented.
  const pipelineDoc =
    /pull request|code review|ci\/cd|pipeline|continuous integration|contributing/i.test(
      docsText,
    );
  const prTemplate = tree.paths.some((path) =>
    /\.github\/pull_request_template/i.test(path),
  );
  if (pipelineDoc || prTemplate || ciFiles.length)
    add(
      12,
      'good',
      95,
      prTemplate
        ? 'A pull request template is present.'
        : 'Change process is documented or enforced by CI.',
      '',
    );
  else
    add(
      12,
      'critical',
      10,
      'No documented change process, PR template or CI gate found.',
      'Document the review and CI steps contributors must follow.',
    );

  // 14. Versioning or changelog maintained.
  const changelog = pickText(tree, [
    'CHANGELOG.md',
    'HISTORY.md',
    'RELEASES.md',
    'docs/changelog.md',
  ]);
  const versioned =
    tree.texts.has('package.json') &&
    /"version"\s*:/.test(tree.texts.get('package.json') ?? '');
  if (changelog)
    add(13, 'good', 100, `${changelog.name} records releases.`, '');
  else if (versioned)
    add(
      13,
      'warning',
      55,
      'A package version is declared but no changelog was found.',
      'Keep a CHANGELOG.md with one section per release.',
    );
  else
    add(
      13,
      'critical',
      10,
      'No changelog or declared version found.',
      'Add a changelog and tag releases so changes can be traced.',
    );

  // 15. Deployment documented.
  const deployDoc = /deploy|deployment|release process|ship to/i.test(docsText);
  const deployWorkflow = tree.paths.some((path) =>
    /\.github\/workflows\/[^/]*deploy/i.test(path),
  );
  if (context.deployCommand || deployWorkflow || deployDoc)
    add(
      14,
      'good',
      100,
      context.deployCommand
        ? 'A deploy command is configured in Gantry.'
        : 'Deployment is documented or automated in CI.',
      '',
    );
  else
    add(
      14,
      'critical',
      10,
      'No deploy command, deploy workflow or deployment docs found.',
      'Document the deployment steps and configure a deploy command.',
    );

  // 16. Observability documented.
  const observabilityDeps = deps.filter((name) =>
    /sentry|prometheus|datadog|opentelemetry|winston|pino|grafana/.test(name),
  );
  const observabilityDoc =
    /observability|metrics|structured log|monitoring/i.test(docsText);
  if (observabilityDeps.length || observabilityDoc)
    add(
      15,
      'good',
      90,
      observabilityDeps.length
        ? `Observability libraries present: ${observabilityDeps.slice(0, 4).join(', ')}.`
        : 'Observability is documented in the repo.',
      '',
    );
  else
    add(
      15,
      'warning',
      40,
      'No observability libraries or documentation found.',
      'Document logs/metrics and add structured logging or an APM agent.',
    );

  // 17. Input validation enforced.
  const validationDeps = deps.filter((name) =>
    /^(?:zod|joi|yup|ajv|class-validator|valibot|superstruct|pydantic)$/.test(
      name,
    ),
  );
  const validationCode =
    /\b(?:z\.object|validate\(|parse\(|safeParse\(|@Is[A-Z]|pydantic|BaseModel)\b/.test(
      allText,
    );
  if (validationDeps.length || validationCode)
    add(
      16,
      'good',
      95,
      validationDeps.length
        ? `Validation library present: ${validationDeps.slice(0, 4).join(', ')}.`
        : 'Validation calls found in source.',
      '',
    );
  else
    add(
      16,
      'warning',
      40,
      'No validation library or validation calls found.',
      'Validate inputs at the boundary with a schema library.',
    );

  // 18. Typed interfaces instead of stringly-typed data.
  const typedCount = sourcePaths.filter((path) =>
    /\.(?:ts|tsx|go|rs|java|kt|cs|swift|scala)$/i.test(path),
  ).length;
  const typedRatio = sourceCount ? typedCount / sourceCount : 0;
  const typedStatus: AuditStatus = !sourceCount
    ? 'unknown'
    : typedRatio >= 0.6
      ? 'good'
      : typedRatio >= 0.2
        ? 'warning'
        : 'critical';
  add(
    17,
    typedStatus,
    typedStatus === 'good' ? 100 : typedStatus === 'warning' ? 60 : 20,
    `${typedCount} typed source file(s) of ${sourceCount}.`,
    'Introduce typed interfaces or structs for data that crosses module boundaries.',
  );

  // 19. Localization or language support.
  const i18nPaths = tree.paths.filter((path) =>
    /(?:^|\/)(?:i18n|locale|locales|translations|lang)(?:\/|$)/i.test(path),
  );
  const i18nDeps = deps.filter((name) =>
    /i18n|intl|lingui|polyglot/.test(name),
  );
  const i18nDoc = /localiz|internationali[sz]ation|i18n/i.test(docsText);
  if (i18nPaths.length || i18nDeps.length || i18nDoc)
    add(
      18,
      'good',
      90,
      i18nPaths.length
        ? `Localization files found: ${i18nPaths.slice(0, 3).join(', ')}.`
        : 'Language support is documented or installed.',
      '',
    );
  else
    add(
      18,
      'unknown',
      50,
      'No localization files, packages or documentation found.',
      'If the product is public-facing, add i18n scaffolding and document supported languages.',
    );

  // 20. Accessibility compliance for public interfaces.
  const a11yDeps = deps.filter((name) => /a11y|axe|pa11y/.test(name));
  const ariaCount = count(
    allText,
    /\baria-[a-z]+=|\brole="(?:button|dialog|navigation)"/g,
  );
  const a11yDoc = /accessib|wcag|a11y/i.test(docsText);
  const hasUi = tree.paths.some((path) =>
    /\.(?:tsx|jsx|html|vue|svelte)$/i.test(path),
  );
  if (a11yDeps.length || a11yDoc || ariaCount >= 3)
    add(
      19,
      'good',
      90,
      a11yDeps.length
        ? `Accessibility tooling present: ${a11yDeps.slice(0, 3).join(', ')}.`
        : 'Accessibility attributes or guidance found.',
      '',
    );
  else if (hasUi)
    add(
      19,
      'warning',
      40,
      'UI files found but no accessibility tooling, guidance or ARIA attributes.',
      'Add axe checks and review keyboard/screen-reader paths for public screens.',
    );
  else
    add(
      19,
      'unknown',
      50,
      'No public UI files detected.',
      'If screens are added, include accessibility checks in CI.',
    );

  // 21. Deployment rollback documented.
  const rollbackDoc =
    /rollback|roll back|revert (?:the )?deploy|previous release/i.test(
      docsText,
    );
  if (rollbackDoc) add(20, 'good', 100, 'Rollback steps are documented.', '');
  else
    add(
      20,
      'critical',
      5,
      'No rollback or revert procedure found in the docs.',
      'Document how to roll back a bad release and verify it in staging.',
    );

  // 22. Monitoring or alerting configured.
  const monitoringDeps = deps.filter((name) =>
    /sentry|datadog|prometheus|grafana|pagerduty|opsgenie|slack/.test(name),
  );
  const monitoringDoc = /alert(?:ing)?|monitoring|on-call|incident/i.test(
    docsText,
  );
  const monitoringFile = tree.paths.some((path) =>
    /(?:^|\/)(?:monitoring|alerts?|sentry|prometheus)[^/]*\.(?:ya?ml|json|ts|js|py)$/i.test(
      path,
    ),
  );
  if (monitoringDeps.length || monitoringFile || monitoringDoc)
    add(
      21,
      'good',
      90,
      monitoringDeps.length
        ? `Monitoring/alerting packages present: ${monitoringDeps.slice(0, 4).join(', ')}.`
        : 'Monitoring or alerting is documented or configured.',
      '',
    );
  else
    add(
      21,
      'critical',
      10,
      'No monitoring configuration, alerting docs or packages found.',
      'Add error alerting and document who is notified when a deploy fails.',
    );

  const counts = items.reduce<Record<AuditStatus, number>>(
    (acc, item) => ({ ...acc, [item.status]: acc[item.status] + 1 }),
    { good: 0, warning: 0, critical: 0, unknown: 0 },
  );
  return {
    summary: `Static readiness audit of ${context.fullName}: ${counts.good} good, ${counts.warning} warning, ${counts.critical} critical, ${counts.unknown} unknown across ${items.length} checks.`,
    items,
    filesScanned: tree.paths.length,
  };
}
