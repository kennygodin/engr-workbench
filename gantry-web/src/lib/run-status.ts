import type { RunStatus } from "./types";

export const ACTIVE_STATUSES: RunStatus[] = [
  "queued",
  "indexing",
  "generating",
  "planning",
  "making",
  "checking",
  "verifying",
  "opening_pr",
];

export const WAITING_STATUSES: RunStatus[] = [
  "awaiting_plan_approval",
  "awaiting_change_approval",
];

export const isActive = (status: RunStatus) => ACTIVE_STATUSES.includes(status);
export const isWaiting = (status: RunStatus) =>
  WAITING_STATUSES.includes(status);

export const RUN_STATUS_LABEL: Record<RunStatus, string> = {
  queued: "Queued",
  indexing: "Indexing",
  generating: "Generating",
  planning: "Planning",
  awaiting_plan_approval: "Plan ready",
  making: "Making",
  checking: "Checking",
  verifying: "Verifying",
  awaiting_change_approval: "Ready for review",
  opening_pr: "Opening PR",
  pr_opened: "PR opened",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};
