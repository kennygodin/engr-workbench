/** Pure guardrails for rolling back a recorded deployment (P10). */

export type RollbackInput = {
  kind?: string | null;
  status?: string | null;
  rolledBack?: boolean;
  command?: string | null;
};

export type RollbackDecision = {
  allowed: boolean;
  code?:
    | 'no_target'
    | 'not_deployed'
    | 'failed'
    | 'already_rolled_back'
    | 'no_command';
  message?: string;
};

export function evaluateRollback(input: RollbackInput): RollbackDecision {
  if (!input.command?.trim()) {
    return {
      allowed: false,
      code: 'no_command',
      message: 'No rollback command configured for this repo.',
    };
  }
  if (!input.kind || !input.status) {
    return {
      allowed: false,
      code: 'no_target',
      message: 'Deployment not found for this repo.',
    };
  }
  if (input.kind !== 'deploy') {
    return {
      allowed: false,
      code: 'not_deployed',
      message: 'Only a completed deploy can be rolled back.',
    };
  }
  if (input.status !== 'ok') {
    return {
      allowed: false,
      code: 'failed',
      message: `Cannot roll back a ${input.status} deployment.`,
    };
  }
  if (input.rolledBack) {
    return {
      allowed: false,
      code: 'already_rolled_back',
      message: 'This deployment has already been rolled back.',
    };
  }
  return { allowed: true };
}
