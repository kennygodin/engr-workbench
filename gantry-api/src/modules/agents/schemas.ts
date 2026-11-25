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
        healthNote: z.string().describe('One sentence explaining the health'),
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

/** JSON Schema for the agent's structured output. */
export function toOutputSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...json } = z.toJSONSchema(schema) as Record<
    string,
    unknown
  >;
  return json;
}
