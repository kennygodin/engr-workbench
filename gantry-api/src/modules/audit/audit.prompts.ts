/** The readiness checks the audit engine scores, in the order rows appear on the dashboard. */
export const AUDIT_CHECKS = [
  'README present and accurate',
  'Build or typecheck command configured',
  'Tests exist and run',
  'Lint configured and passing',
  'CI pipeline configured',
  'Security policy documented',
  'Dependency lockfile committed',
  'No hard-coded secrets',
  'Public functions documented',
  'Error handling and logging in place',
  'Health or diagnostics documented',
  'Test coverage of the main path',
  'Change pipeline integration documented',
  'Versioning or changelog maintained',
  'Deployment documented',
  'Observability (logs/metrics) documented',
  'Input validation enforced',
  'Typed interfaces instead of stringly-typed data',
  'Localization or language support',
  'Accessibility compliance for public interfaces',
  'Deployment rollback documented',
  'Monitoring or alerting configured',
] as const;

export const AUDIT_INSTRUCTIONS = `You are the Gantry audit engine. Audit the codebase read-only and return readiness scores for the checks in this list. Do not modify anything, create files, or run commands that change state. For each check return the check's title, a status ("good" | "warning" | "critical" | "unknown"), a score from 0 to 100, evidence (a short sentence on what you found), and a recommendation (what would improve it, or "" when it is good). Return one item per check, in the list order, and respond only with a JSON object matching the schema.`;

export function auditPrompt(fullName: string) {
  const list = AUDIT_CHECKS.map(
    (check, index) => `${index + 1}. ${check}`,
  ).join('\n');
  return `Audit the readiness of the repository ${fullName} for making changes. Run the ${AUDIT_CHECKS.length} readiness checks below and score each.\n\n${list}`;
}
