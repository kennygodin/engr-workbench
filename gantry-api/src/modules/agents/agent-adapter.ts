import type { RunEventInput } from '../events/run-event.types';

export type AgentRole = 'index' | 'plan' | 'maker' | 'checker' | 'audit';

export type AgentRunInput = {
  role: AgentRole;
  /** The task for this step. */
  prompt: string;
  /** Instructions for the role, appended to the agent's own system prompt. */
  instructions: string;
  /** Folder the agent works in: a clone (read-only roles) or the run's worktree. */
  cwd: string;
  /** When set, the agent must finish with JSON matching this schema. */
  outputSchema?: Record<string, unknown>;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Receives text, tool calls and errors as they happen. */
  onEvent: (event: RunEventInput) => void;
};

export type AgentRunResult = {
  ok: boolean;
  summary: string;
  structured?: unknown;
  costUsd: number;
  numTurns: number;
  error?: string;
};

/** Every agent engine sits behind this, so the pipeline never depends on which one ran. */
export interface AgentAdapter {
  readonly id: string;
  run(input: AgentRunInput): Promise<AgentRunResult>;
}

export const AGENT_ADAPTER = Symbol('AGENT_ADAPTER');

/** Tools each role may use. Only the maker can change files or run commands. */
export const ROLE_TOOLS: Record<AgentRole, string[]> = {
  index: ['Read', 'Grep', 'Glob'],
  plan: ['Read', 'Grep', 'Glob'],
  checker: ['Read', 'Grep', 'Glob'],
  maker: ['Read', 'Grep', 'Glob', 'Edit', 'Write', 'Bash'],
  audit: ['Read', 'Grep', 'Glob'],
};
