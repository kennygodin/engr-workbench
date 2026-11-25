import { RiGitRepositoryLine, RiPulseLine } from "@remixicon/react";
import { Link } from "react-router";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { StatCard } from "@/components/common/stat-card";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useRepos } from "@/features/repos/api";
import { RunsTable } from "@/features/runs/components/runs-table";
import { useRuns } from "@/features/runs/api";
import { usd } from "@/lib/format";
import { isActive, isWaiting } from "@/lib/run-status";

export function OverviewPage() {
  const repos = useRepos();
  const runs = useRuns();

  if (repos.isPending || runs.isPending) return <LoadingBlock rows={6} />;
  if (repos.error) return <ErrorBlock error={repos.error} />;
  if (runs.error) return <ErrorBlock error={runs.error} />;

  const modules = repos.data.reduce(
    (sum, repo) => sum + (repo._count?.modules ?? 0),
    0,
  );
  const active = runs.data.filter((run) => isActive(run.status)).length;
  const waiting = runs.data.filter((run) => isWaiting(run.status));
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const spend = runs.data
    .filter((run) => new Date(run.createdAt).getTime() > weekAgo)
    .reduce((sum, run) => sum + Number(run.costUsd), 0);
  const prs = runs.data.filter((run) => run.status === "pr_opened").length;

  return (
    <>
      <PageHeader
        title="Overview"
        description="What Gantry knows about your systems, and what its agents are doing."
        actions={
          <Button render={<Link to="/repos" />}>
            <RiGitRepositoryLine data-icon="inline-start" />
            Connect repository
          </Button>
        }
      />
      <div className="flex flex-col gap-6 p-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard
            label="Repositories"
            value={repos.data.length}
            hint={`${modules} modules mapped`}
          />
          <StatCard
            label="Active runs"
            value={active}
            hint="Indexing, planning or building"
          />
          <StatCard
            label="Waiting for you"
            value={waiting.length}
            hint="Plans and changes to approve"
            tone={waiting.length ? "warning" : undefined}
          />
          <StatCard
            label="Pull requests opened"
            value={prs}
            hint="From recent runs"
          />
          <StatCard label="Agent spend" value={usd(spend)} hint="Last 7 days" />
        </div>

        {waiting.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Waiting for approval</CardTitle>
              <CardAction>
                <Button
                  variant="link"
                  size="sm"
                  render={<Link to="/approvals" />}
                >
                  Open inbox
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="px-0">
              <RunsTable runs={waiting.slice(0, 5)} />
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Recent runs</CardTitle>
            <CardAction>
              <Button variant="link" size="sm" render={<Link to="/runs" />}>
                All runs
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className={runs.data.length ? "px-0" : undefined}>
            {runs.data.length ? (
              <RunsTable runs={runs.data.slice(0, 10)} />
            ) : (
              <EmptyState
                icon={<RiPulseLine />}
                title="No runs yet"
                description="Connect a repository to index it, then request a change on any module."
              />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
