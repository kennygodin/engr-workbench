import type { DefaultJobOptions } from 'bullmq';

/** Every BullMQ queue. Never inline a queue name string. */
export const QUEUES = {
  INDEX: 'index',
  PIPELINE: 'pipeline',
  AUDIT: 'audit',
  SECURITY: 'security',
  RUNTIME_SECURITY: 'runtime_security',
  TESTS: 'tests',
  REPO_SYNC: 'repo_sync',
  DEPLOY: 'deploy',
} as const;

export const PIPELINE_JOBS = {
  PLAN: 'plan',
  EXECUTE: 'execute',
  OPEN_PR: 'open-pr',
  GENERATE: 'generate',
} as const;

export type DeployJob = { deploymentId: string };
export type RunJob = { runId: string };
export type AuditJob = { reportId: string };
export type SecurityJob = { reportId: string };
export type RuntimeSecurityJob = { reportId: string };
export type TestSuiteJob = { runId: string };

/**
 * Agent jobs are expensive and not safe to replay blindly, so they run once.
 * A failed run is retried by a person from the UI.
 */
export const DEFAULT_JOB_OPTIONS: DefaultJobOptions = {
  attempts: 1,
  removeOnComplete: { age: 24 * 60 * 60 },
  removeOnFail: { age: 7 * 24 * 60 * 60 },
};
