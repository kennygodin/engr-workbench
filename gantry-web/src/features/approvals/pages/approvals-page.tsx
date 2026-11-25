import { RiInboxLine } from "@remixicon/react";
import { Link } from "react-router";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { RunStatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useRuns } from "@/features/runs/api";
import { firstLine, timeAgo, usd } from "@/lib/format";
import { isWaiting } from "@/lib/run-status";

export function ApprovalsPage() {
  const runs = useRuns();
  const waiting = runs.data?.filter((run) => isWaiting(run.status)) ?? [];

  return (
    <>
      <PageHeader
        title="Approvals"
        description="Nothing is written before a person approves the plan, and nothing is opened as a PR before a person approves the change."
      />
      <div className="flex flex-col gap-3 p-6">
        {runs.isPending ? (
          <LoadingBlock />
        ) : runs.error ? (
          <ErrorBlock error={runs.error} />
        ) : waiting.length === 0 ? (
          <EmptyState
            icon={<RiInboxLine />}
            title="Inbox zero"
            description="No plans or changes are waiting for you."
          />
        ) : (
          waiting.map((run) => (
            <div
              key={run.id}
              className="bg-card flex items-center gap-4 border p-4"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex items-center gap-2">
                  <RunStatusBadge status={run.status} />
                  <span className="text-muted-foreground text-[11px]">
                    {run.repo?.fullName}{" "}
                    {run.module ? `› ${run.module.name}` : ""} ·{" "}
                    {timeAgo(run.updatedAt)} · {usd(run.costUsd)}
                  </span>
                </div>
                <span className="truncate text-sm font-medium">
                  {firstLine(run.prompt, 140)}
                </span>
              </div>
              <Button render={<Link to={`/runs/${run.id}`} />}>
                {run.status === "awaiting_plan_approval"
                  ? "Review plan"
                  : "Review change"}
              </Button>
            </div>
          ))
        )}
      </div>
    </>
  );
}
