export type RunEventType =
  'status' | 'step' | 'text' | 'tool' | 'log' | 'error' | 'cost';

export type RunEventInput = {
  type: RunEventType;
  message: string;
  stepId?: string;
  data?: Record<string, unknown>;
};

/** What clients receive, over SSE or from the events list. */
export type RunEventView = {
  id: string;
  runId: string;
  stepId: string | null;
  type: string;
  message: string;
  data: unknown;
  at: string;
};

export const runChannel = (runId: string) => `gantry:run:${runId}`;
export const RUN_CHANNEL_PATTERN = 'gantry:run:*';
