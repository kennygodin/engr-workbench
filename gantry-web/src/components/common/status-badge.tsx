import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { RUN_STATUS_LABEL, isActive } from "@/lib/run-status";
import type { ModuleHealth, RepoStatus, RunStatus } from "@/lib/types";

type Tone = "success" | "warning" | "danger" | "info" | "neutral";

const RUN_TONE: Record<RunStatus, Tone> = {
  queued: "neutral",
  indexing: "info",
  generating: "info",
  planning: "info",
  awaiting_plan_approval: "warning",
  making: "info",
  checking: "info",
  verifying: "info",
  awaiting_change_approval: "warning",
  opening_pr: "info",
  pr_opened: "success",
  completed: "success",
  failed: "danger",
  cancelled: "neutral",
};

function Dot({ pulse }: { pulse?: boolean }) {
  return (
    <span className="relative inline-flex size-1.5">
      {pulse && (
        <span className="absolute inline-flex size-full animate-ping bg-current opacity-60 motion-reduce:animate-none" />
      )}
      <span className="relative inline-flex size-1.5 bg-current" />
    </span>
  );
}

export function RunStatusBadge({
  status,
  className,
}: {
  status: RunStatus;
  className?: string;
}) {
  return (
    <Badge variant={RUN_TONE[status]} className={cn("gap-1.5", className)}>
      <Dot pulse={isActive(status)} />
      {RUN_STATUS_LABEL[status]}
    </Badge>
  );
}

const REPO_TONE: Record<RepoStatus, Tone> = {
  pending: "neutral",
  cloning: "info",
  indexing: "info",
  ready: "success",
  failed: "danger",
};

const REPO_LABEL: Record<RepoStatus, string> = {
  pending: "Queued",
  cloning: "Cloning",
  indexing: "Indexing",
  ready: "Ready",
  failed: "Failed",
};

export function RepoStatusBadge({ status }: { status: RepoStatus }) {
  return (
    <Badge variant={REPO_TONE[status]} className="gap-1.5">
      <Dot pulse={status === "cloning" || status === "indexing"} />
      {REPO_LABEL[status]}
    </Badge>
  );
}

const HEALTH_TONE: Record<ModuleHealth, Tone> = {
  good: "success",
  warning: "warning",
  critical: "danger",
  unknown: "neutral",
};

const HEALTH_LABEL: Record<ModuleHealth, string> = {
  good: "Healthy",
  warning: "Needs work",
  critical: "Critical",
  unknown: "Unknown",
};

export function HealthBadge({ health }: { health: ModuleHealth }) {
  return <Badge variant={HEALTH_TONE[health]}>{HEALTH_LABEL[health]}</Badge>;
}

/** Thin stacked bar of module health for a repo. */
export function HealthBar({
  counts,
}: {
  counts: Record<ModuleHealth, number>;
}) {
  const total = counts.good + counts.warning + counts.critical + counts.unknown;
  if (!total) return <span className="text-muted-foreground">—</span>;
  const part = (n: number) => `${(n / total) * 100}%`;
  return (
    <div
      className="bg-muted flex h-1.5 w-28 overflow-hidden"
      title={`${counts.good} healthy · ${counts.warning} need work · ${counts.critical} critical`}
    >
      <div
        className="bg-status-success-foreground"
        style={{ width: part(counts.good) }}
      />
      <div
        className="bg-status-warning-foreground"
        style={{ width: part(counts.warning) }}
      />
      <div
        className="bg-status-danger-foreground"
        style={{ width: part(counts.critical) }}
      />
    </div>
  );
}
