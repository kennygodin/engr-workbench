import {
  RiCheckLine,
  RiCloseLine,
  RiLoader4Line,
  RiTimeLine,
} from "@remixicon/react";
import { cn } from "@/lib/utils";
import { duration } from "@/lib/format";
import type { Run, RunStep, StepRole } from "@/lib/types";

type StageState = "done" | "active" | "waiting" | "failed" | "pending";
type Stage = { key: string; label: string; state: StageState; detail?: string };

const ORDER = [
  "queued",
  "planning",
  "awaiting_plan_approval",
  "making",
  "checking",
  "verifying",
  "awaiting_change_approval",
  "opening_pr",
  "pr_opened",
];

function latest(steps: RunStep[], role: StepRole) {
  return [...steps].reverse().find((step) => step.role === role);
}

function fromStep(step: RunStep | undefined): StageState {
  if (!step) return "pending";
  if (step.status === "running") return "active";
  return step.status === "succeeded" ? "done" : "failed";
}

function stepDetail(step: RunStep | undefined) {
  if (!step) return undefined;
  const time = duration(step.startedAt, step.finishedAt);
  return step.attempt > 1 ? `Attempt ${step.attempt} · ${time}` : time;
}

/** Derives the change pipeline's stages from the run's status and recorded steps. */
export function changeStages(run: Run): Stage[] {
  const steps = run.steps ?? [];
  const at = ORDER.indexOf(run.status);
  const reached = (status: string) => at >= ORDER.indexOf(status) && at !== -1;
  const plan = latest(steps, "plan");
  const maker = latest(steps, "maker");
  const checker = latest(steps, "checker");
  const verify = latest(steps, "verify");
  const pr = latest(steps, "pr");
  const finished = ["pr_opened", "completed"].includes(run.status);

  return [
    {
      key: "plan",
      label: "Plan",
      state: fromStep(plan),
      detail: stepDetail(plan),
    },
    {
      key: "plan-approval",
      label: "Plan approval",
      state:
        run.status === "awaiting_plan_approval"
          ? "waiting"
          : maker || reached("making")
            ? "done"
            : "pending",
      detail:
        run.status === "awaiting_plan_approval" ? "Waiting for you" : undefined,
    },
    {
      key: "maker",
      label: "Maker",
      state: fromStep(maker),
      detail: stepDetail(maker),
    },
    {
      key: "checker",
      label: "Checker",
      state: fromStep(checker),
      detail:
        checker && run.checkerVerdict
          ? `${run.checkerVerdict.verdict === "approve" ? "Approved" : "Rejected"} · ${stepDetail(checker)}`
          : stepDetail(checker),
    },
    {
      key: "verify",
      label: "Build & tests",
      state: fromStep(verify),
      detail: stepDetail(verify),
    },
    {
      key: "change-approval",
      label: "Change approval",
      state:
        run.status === "awaiting_change_approval"
          ? "waiting"
          : pr || finished
            ? "done"
            : "pending",
      detail:
        run.status === "awaiting_change_approval"
          ? "Waiting for you"
          : undefined,
    },
    {
      key: "pr",
      label: "Pull request",
      state: finished ? "done" : fromStep(pr),
      detail: pr?.summary ? "Opened" : undefined,
    },
  ];
}

export function indexStages(run: Run): Stage[] {
  const step = latest(run.steps ?? [], "index");
  return [
    {
      key: "sync",
      label: "Clone & sync",
      state: step
        ? "done"
        : run.status === "failed"
          ? "failed"
          : run.status === "indexing"
            ? "active"
            : "pending",
    },
    {
      key: "index",
      label: "Map modules",
      state: fromStep(step),
      detail: stepDetail(step),
    },
  ];
}

const ICON: Record<StageState, typeof RiCheckLine> = {
  done: RiCheckLine,
  active: RiLoader4Line,
  waiting: RiTimeLine,
  failed: RiCloseLine,
  pending: RiTimeLine,
};

export function PipelineStepper({ stages }: { stages: Stage[] }) {
  return (
    <ol className="flex flex-col">
      {stages.map((stage, index) => {
        const Icon = ICON[stage.state];
        return (
          <li key={stage.key} className="relative flex gap-3 pb-5 last:pb-0">
            {index < stages.length - 1 && (
              <span
                className={cn(
                  "absolute top-6 bottom-0 left-[11px] w-px",
                  stage.state === "done" ? "bg-primary/50" : "bg-border",
                )}
              />
            )}
            <span
              className={cn(
                "relative z-10 flex size-6 shrink-0 items-center justify-center border",
                stage.state === "done" &&
                  "border-primary bg-primary text-primary-foreground",
                stage.state === "active" && "border-primary text-primary",
                stage.state === "waiting" &&
                  "border-status-warning-foreground bg-status-warning text-status-warning-foreground",
                stage.state === "failed" &&
                  "border-destructive bg-destructive/10 text-destructive",
                stage.state === "pending" &&
                  "border-border text-muted-foreground/50",
              )}
            >
              <Icon
                className={cn(
                  "size-3.5",
                  stage.state === "active" &&
                    "animate-spin motion-reduce:animate-none",
                )}
              />
            </span>
            <div className="flex min-w-0 flex-col pt-0.5">
              <span
                className={cn(
                  "text-xs font-medium",
                  stage.state === "pending" && "text-muted-foreground",
                )}
              >
                {stage.label}
              </span>
              {stage.detail && (
                <span className="text-muted-foreground truncate text-[11px]">
                  {stage.detail}
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
