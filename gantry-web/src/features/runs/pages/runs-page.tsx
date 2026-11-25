import { useState } from "react";
import { RiPulseLine } from "@remixicon/react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { Button } from "@/components/ui/button";
import { isActive, isWaiting } from "@/lib/run-status";
import type { Run } from "@/lib/types";
import { useRuns } from "../api";
import { RunsTable } from "../components/runs-table";

const FILTERS: { key: string; label: string; match: (run: Run) => boolean }[] =
  [
    { key: "all", label: "All", match: () => true },
    { key: "active", label: "Running", match: (run) => isActive(run.status) },
    {
      key: "waiting",
      label: "Waiting for you",
      match: (run) => isWaiting(run.status),
    },
    {
      key: "prs",
      label: "PR opened",
      match: (run) => run.status === "pr_opened",
    },
    { key: "failed", label: "Failed", match: (run) => run.status === "failed" },
  ];

export function RunsPage() {
  const runs = useRuns();
  const [filter, setFilter] = useState("all");
  const match = FILTERS.find((f) => f.key === filter)?.match ?? (() => true);

  return (
    <>
      <PageHeader
        title="Runs"
        description="Every indexing and change run across your repositories."
      />
      <div className="flex flex-col gap-4 p-6">
        <div className="flex gap-1.5">
          {FILTERS.map((f) => (
            <Button
              key={f.key}
              size="xs"
              variant={f.key === filter ? "default" : "outline"}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              {runs.data ? ` (${runs.data.filter(f.match).length})` : ""}
            </Button>
          ))}
        </div>
        {runs.isPending ? (
          <LoadingBlock />
        ) : runs.error ? (
          <ErrorBlock error={runs.error} />
        ) : runs.data.filter(match).length === 0 ? (
          <EmptyState icon={<RiPulseLine />} title="No runs here" />
        ) : (
          <div className="border">
            <RunsTable runs={runs.data.filter(match)} />
          </div>
        )}
      </div>
    </>
  );
}
