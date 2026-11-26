import { z } from 'zod';

const nullableString = z.string().nullable();

export const indexSchema = z.object({
  language: z.string().describe('Main language, e.g. TypeScript, Java'),
  frameworks: z.array(z.string()).describe('e.g. NestJS, React, Spring Boot'),
  commands: z.object({
    install: nullableString.describe('Exact install command, or null'),
    build: nullableString.describe('Exact build or typecheck command, or null'),
    test: nullableString.describe(
      'Exact command that runs the unit tests, or null',
    ),
  }),
  modules: z
    .array(
      z.object({
        name: z
          .string()
          .describe('Business-facing name, e.g. "KYC", "Payouts"'),
        summary: z.string().describe('Two or three sentences on what it does'),
        paths: z
          .array(z.string())
          .describe('Folders or files, relative to the repo root'),
        health: z.enum(['good', 'warning', 'critical']),
        healthNote: z
          .string()
          .describe('One sentence explaining the health')
          .optional(),
        /// User stories the module enables, for the new-project workflow.
        userStories: z.array(z.string()).optional(),
        /// Acceptance criteria the module must meet.
        acceptanceCriteria: z.array(z.string()).optional(),
        /// Screens (pages) the module has — screen-level modeling.
        screens: z
          .array(
            z.object({
              name: z.string().describe('Screen name, e.g. "KYC Flow"'),
              path: z.string().describe('Route or file path'),
              title: z.string().optional(),
              description: z.string().optional(),
            }),
          )
          .optional(),
        features: z.array(
          z.object({
            name: z.string(),
            description: z.string(),
            userStories: z
              .array(z.string())
              .describe('"As a <role>, I can <action>"'),
          }),
        ),
        endpoints: z.array(
          z.object({
            method: z
              .string()
              .describe('HTTP method, or ROUTE for a frontend page'),
            path: z.string(),
            description: z.string(),
          }),
        ),
        testFiles: z.array(z.string()),
      }),
    )
    .describe('3 to 15 functional modules'),
});
export type IndexOutput = z.infer<typeof indexSchema>;

export const planSchema = z.object({
  summary: z
    .string()
    .describe('What will change and why, in two or three sentences'),
  steps: z.array(
    z.object({
      title: z.string(),
      detail: z.string(),
      files: z.array(z.string()),
    }),
  ),
  filesToTouch: z.array(z.string()),
  acceptanceCriteria: z
    .array(z.string())
    .describe('Checkable statements the change must meet'),
  risks: z.array(z.string()),
});
export type PlanOutput = z.infer<typeof planSchema>;

export const checkerSchema = z.object({
  verdict: z.enum(['approve', 'reject']),
  summary: z.string(),
  comments: z.array(
    z.object({
      file: z.string(),
      line: z.number().int().nullable(),
      severity: z.enum(['blocker', 'suggestion']),
      comment: z.string(),
    }),
  ),
});
export type CheckerOutput = z.infer<typeof checkerSchema>;

const auditItemSchema = z.object({
  title: z.string().describe('The readiness check this row audits'),
  status: z
    .enum(['good', 'warning', 'critical', 'unknown'])
    .describe('How ready the repo is for this check'),
  score: z
    .number()
    .int()
    .min(0)
    .max(100)
    .describe('Readiness score for the check, 0 to 100'),
  evidence: z.string().describe('What the audit looked at to make this call'),
  recommendation: z
    .string()
    .describe('What would improve it, or an empty string when it is good'),
});

/** Output of the audit engine: one row per readiness check. */
export const auditSchema = z.object({
  summary: z.string().describe('One-line overall assessment of the repository'),
  items: z.array(auditItemSchema).describe('One row per readiness check'),
});

/** Output of a read-only requirements/documentation generation run (P16). */
export const requirementsGenerationSchema = z.object({
  summary: z.string().describe('One-line summary of what was generated'),
  requirements: z
    .array(
      z.object({
        key: z
          .string()
          .describe('Short stable key such as REQ-001; empty to assign one'),
        title: z.string().describe('Concise requirement title'),
        body: z
          .string()
          .describe(
            'Detailed requirement: behaviour, constraints and rationale',
          ),
        story: z
          .string()
          .describe(
            'Exact indexed user story this elaborates, or empty string',
          ),
        acceptanceCriteria: z
          .array(z.string())
          .describe('Specific, checkable statements'),
      }),
    )
    .describe('Detailed requirements; empty for a documentation-only run'),
  documents: z
    .array(
      z.object({
        kind: z
          .string()
          .describe('One of requirements, architecture, user_guide or api'),
        title: z.string(),
        content: z.string().describe('Full markdown document'),
      }),
    )
    .describe('Generated product documents'),
});
export type RequirementsGenerationOutput = z.infer<
  typeof requirementsGenerationSchema
>;

/** JSON Schema for the agent's structured output. */
export function toOutputSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...json } = z.toJSONSchema(schema) as Record<
    string,
    unknown
  >;
  return json;
}
