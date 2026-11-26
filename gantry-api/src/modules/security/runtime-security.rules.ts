/**
 * Pure rules for P12 runtime security checks. No network, Prisma or Nest here:
 * callers fetch the target and pass the response in, so behaviour is testable.
 */

export type RuntimeSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type RuntimeCategory = 'secret' | 'sast' | 'dependency' | 'config';

export type RuntimeFinding = {
  category: RuntimeCategory;
  severity: RuntimeSeverity;
  title: string;
  description: string;
  evidence: string | null;
  recommendation: string;
};

export type RuntimeResponse = {
  url: string;
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
};

type Advisory = {
  name: string;
  fixed: string;
  severity: RuntimeSeverity;
  cve: string;
  title: string;
};

/** Small offline advisory catalog; no paid or rate-limited CVE service needed. */
export const DEPENDENCY_ADVISORIES: Advisory[] = [
  {
    name: 'lodash',
    fixed: '4.17.21',
    severity: 'high',
    cve: 'CVE-2021-23337',
    title: 'Prototype pollution in lodash',
  },
  {
    name: 'minimist',
    fixed: '1.2.6',
    severity: 'critical',
    cve: 'CVE-2021-44906',
    title: 'Prototype pollution in minimist',
  },
  {
    name: 'axios',
    fixed: '1.6.0',
    severity: 'medium',
    cve: 'CVE-2023-45857',
    title: 'Axios XSRF token leak',
  },
];

const SECRET_PATTERNS: Array<{ name: string; pattern: RegExp }> = [
  { name: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'GitHub token', pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g },
  { name: 'Stripe live key', pattern: /\bsk_live_[A-Za-z0-9]{10,}\b/g },
  {
    name: 'private key',
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g,
  },
];

function header(
  headers: RuntimeResponse['headers'],
  name: string,
): string | undefined {
  const value = headers[name.toLowerCase()];
  return Array.isArray(value) ? value.join(', ') : value;
}

/** Never write a full credential into the database or the activity log. */
function redact(match: string): string {
  if (match.length <= 10) return `${match.slice(0, 2)}…`;
  return `${match.slice(0, 4)}…${match.slice(-4)}`;
}

/** Headers, exposed credentials and WAF-style response body checks. */
export function evaluateRuntimeResponse(
  response: RuntimeResponse,
): RuntimeFinding[] {
  const findings: RuntimeFinding[] = [];

  if (response.status < 200 || response.status >= 400) {
    findings.push({
      category: 'config',
      severity: response.status >= 500 ? 'high' : 'medium',
      title: `Live endpoint returns HTTP ${response.status}`,
      description: `A runtime check of ${response.url} returned an error status.`,
      evidence: `HTTP ${response.status}`,
      recommendation:
        'Investigate the deployed service before exposing it to users.',
    });
    return findings;
  }

  const missingHeaders: Array<[string, string, RuntimeSeverity]> = [
    ['strict-transport-security', 'HSTS', 'medium'],
    ['content-security-policy', 'Content-Security-Policy', 'medium'],
    ['x-content-type-options', 'X-Content-Type-Options', 'low'],
    ['x-frame-options', 'X-Frame-Options', 'low'],
  ];
  for (const [key, label, severity] of missingHeaders) {
    if (!header(response.headers, key)) {
      findings.push({
        category: 'config',
        severity,
        title: `Missing ${label} header`,
        description: `${response.url} does not send ${label}.`,
        evidence: null,
        recommendation: `Add the ${label} response header at the edge or in the app.`,
      });
    }
  }

  const body = response.body.slice(0, 100_000);
  if (
    /<title>\s*index of\s*\//i.test(body) ||
    /^index of\s*\//i.test(body.trim())
  ) {
    findings.push({
      category: 'config',
      severity: 'high',
      title: 'Directory listing exposed',
      description: `${response.url} appears to list directory contents.`,
      evidence: 'Index of /',
      recommendation:
        'Disable autoindex/directory browsing on the deployed server.',
    });
  }
  if (
    /\bat\s+(object|function|async)\b/i.test(body) &&
    /\berror\b/i.test(body)
  ) {
    findings.push({
      category: 'sast',
      severity: 'high',
      title: 'Stack trace exposed to users',
      description: `${response.url} leaks a server-side stack trace.`,
      evidence:
        body.match(/(?:error|exception)[^\n]{0,120}/i)?.[0]?.slice(0, 160) ??
        null,
      recommendation:
        'Return a generic error page and keep stack traces in server logs.',
    });
  }
  if (/\bdebug\s*=\s*true\b|\bnode_env\s*=\s*development\b/i.test(body)) {
    findings.push({
      category: 'config',
      severity: 'medium',
      title: 'Development/debug configuration exposed',
      description: `${response.url} reveals debug or development configuration.`,
      evidence:
        body
          .match(/\b(?:debug\s*=\s*true|node_env\s*=\s*development)\b/i)?.[0]
          ?.slice(0, 160) ?? null,
      recommendation: 'Disable debug mode in deployed environments.',
    });
  }

  for (const { name, pattern } of SECRET_PATTERNS) {
    const match = body.match(pattern);
    if (!match) continue;
    findings.push({
      category: 'secret',
      severity: 'critical',
      title: `Possible ${name} in live response`,
      description: `${response.url} appears to expose a ${name.toLowerCase()}.`,
      evidence: redact(match[0]),
      recommendation:
        'Remove the credential from the deployed app and rotate it immediately.',
    });
  }

  return findings;
}

function parseVersion(value: string): number[] | null {
  const match = value.match(/\d+(?:\.\d+){0,3}/);
  if (!match) return null;
  return match[0].split('.').map((part) => Number(part));
}

function isOlderThan(current: number[], fixed: number[]): boolean {
  const length = Math.max(current.length, fixed.length);
  for (let index = 0; index < length; index += 1) {
    const left = current[index] ?? 0;
    const right = fixed[index] ?? 0;
    if (left < right) return true;
    if (left > right) return false;
  }
  return false;
}

/** Checks an exposed package.json (or pasted manifest) against the offline catalog. */
export function evaluateDependencyManifest(manifest: string): RuntimeFinding[] {
  let parsed: {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  try {
    parsed = JSON.parse(manifest) as typeof parsed;
  } catch {
    return [];
  }

  const packages: Record<string, string> = {};
  if (parsed.dependencies) Object.assign(packages, parsed.dependencies);
  if (parsed.devDependencies) Object.assign(packages, parsed.devDependencies);
  const findings: RuntimeFinding[] = [];
  for (const advisory of DEPENDENCY_ADVISORIES) {
    const declared = packages[advisory.name];
    if (!declared) continue;
    const current = parseVersion(declared);
    const fixed = parseVersion(advisory.fixed);
    if (!current || !fixed || !isOlderThan(current, fixed)) continue;
    findings.push({
      category: 'dependency',
      severity: advisory.severity,
      title: `${advisory.title} (${advisory.cve})`,
      description: `${advisory.name} ${declared} is below the fixed version ${advisory.fixed}.`,
      evidence: `${advisory.name}@${declared}`,
      recommendation: `Upgrade ${advisory.name} to ${advisory.fixed} or later.`,
    });
  }
  return findings;
}
