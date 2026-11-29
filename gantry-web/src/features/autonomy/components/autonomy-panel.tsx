import {
  RiRobotLine,
  RiCheckLine,
  RiCloseLine,
  RiRefreshLine,
  RiSparklingLine,
} from "@remixicon/react";
import { Checkbox } from "@/components/ui/checkbox";
import { Link } from "react-router";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useActor } from "@/features/identity/actor";
import { timeAgo } from "@/lib/format";
import type { Recommendation, Repo } from "@/lib/types";
import {
  useAutonomyOverview,
  useConfigureAutoFix,
  useRecommendationAction,
  useRefreshRecommendations,
  useStartAutoFix,
} from "../api";

/** Ranked signals and the bounded fix loop. PRs still need a human approver (P15). */
export function AutonomyPanel({ repo }: { repo: Repo }) {
  const overview = useAutonomyOverview(repo.id);
  const { actor } = useActor();
  const refresh = useRefreshRecommendations(repo.id);
  const configure = useConfigureAutoFix(repo.id);
  const act = useRecommendationAction(repo.id);
  const start = useStartAutoFix(repo.id);

  if (overview.isPending) return <LoadingBlock rows={4} />;
  if (overview.error) return <ErrorBlock error={overview.error} />;
  const data = overview.data;
  if (!data) return <LoadingBlock rows={4} />;
  const { policy } = data;

  const startFix = (item: Recommendation) =>
    start.mutate(
      { id: item.id, actor },
      {
        onSuccess: () =>
          toast.success("Fix queued — approve the plan to continue"),
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <RiSparklingLine />
            Recommendations
          </CardTitle>
          <CardDescription>
            Ranked from health probes, test regressions, security findings,
            audit gaps, alerts and the last checker/verify result. Alerts are
            derived signals and cannot be auto-fixed directly.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span>
              Budget: {policy.pipelineMaxAttempts + policy.maxAttempts} attempts
              ({policy.pipelineMaxAttempts} standard + {policy.maxAttempts}{" "}
              autonomous)
            </span>
            <span>
              {policy.maxTurns} turns · ${policy.maxCostUsd} ·{" "}
              {Math.round(policy.timeoutMs / 60_000)} min
            </span>
            <span>Never writes to {policy.defaultBranch}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={refresh.isPending}
              onClick={() =>
                refresh.mutate(undefined, {
                  onSuccess: () => toast.success("Signals refreshed"),
                  onError: (error) => toast.error(error.message),
                })
              }
            >
              {refresh.isPending ? (
                <Spinner />
              ) : (
                <RiRefreshLine data-icon="inline-start" />
              )}
              Refresh signals
            </Button>
            <label className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={policy.repoOptIn}
                onCheckedChange={(checked) =>
                  configure.mutate(checked, {
                    onSuccess: () =>
                      toast.success(
                        `Autonomous fixes ${checked ? "enabled" : "disabled"}`,
                      ),
                    onError: (error) => toast.error(error.message),
                  })
                }
              />
              Enable autonomous fixes for this repo
            </label>
            {!policy.enabled && (
              <Badge variant="warning">
                Disabled globally or for this repo
              </Badge>
            )}
          </div>
          <p className="text-muted-foreground text-xs">
            Starting a fix opens an ordinary change run in a gantry worktree.
            You still approve the plan, then a different checker/admin approves
            the change before any PR is opened.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Signal backlog</CardTitle>
          <CardDescription>
            Deduplicated by source and entity; dismissed items stay dismissed.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {data.recommendations.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Signal</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.recommendations.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="max-w-md">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium">{item.title}</span>
                        <span className="text-muted-foreground text-2xs line-clamp-2">
                          {item.detail}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant="outline">{item.source}</Badge>
                        <Badge
                          variant={
                            item.severity === "critical"
                              ? "destructive"
                              : item.severity === "warning"
                                ? "warning"
                                : "outline"
                          }
                        >
                          {item.severity}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums">{item.score}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          item.status === "open"
                            ? "default"
                            : item.status === "accepted"
                              ? "warning"
                              : "outline"
                        }
                      >
                        {item.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={
                            !policy.enabled ||
                            !item.autoFixable ||
                            item.status !== "open" ||
                            start.isPending
                          }
                          onClick={() => startFix(item)}
                          title={
                            item.autoFixable
                              ? "Start a bounded auto-fix"
                              : "Derived alert — fix its underlying signal"
                          }
                        >
                          <RiRobotLine data-icon="inline-start" />
                          Auto-fix
                        </Button>
                        {item.status === "open" && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Accept recommendation"
                              disabled={act.isPending}
                              onClick={() =>
                                act.mutate(
                                  { id: item.id, action: "accept", actor },
                                  {
                                    onError: (error) =>
                                      toast.error(error.message),
                                  },
                                )
                              }
                            >
                              <RiCheckLine />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Dismiss recommendation"
                              disabled={act.isPending}
                              onClick={() =>
                                act.mutate(
                                  { id: item.id, action: "dismiss", actor },
                                  {
                                    onError: (error) =>
                                      toast.error(error.message),
                                  },
                                )
                              }
                            >
                              <RiCloseLine />
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState
              icon={<RiSparklingLine />}
              title="No signals yet"
              description="Run a health check, test suite, audit or security scan, then refresh."
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Autonomous fixes</CardTitle>
          <CardDescription>
            Every fix links to a normal change run so the plan, diff,
            verification and approvals stay visible.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {data.autoFixRuns.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fix</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Budget used</TableHead>
                  <TableHead>Started</TableHead>
                  <TableHead>Approver</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.autoFixRuns.map((fix) => (
                  <TableRow key={fix.id}>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        {fix.runId ? (
                          <Link className="underline" to={`/runs/${fix.runId}`}>
                            {fix.recommendation?.title ?? "Fix"}
                          </Link>
                        ) : (
                          <span>{fix.recommendation?.title ?? "Fix"}</span>
                        )}
                        {fix.error && (
                          <span className="text-destructive text-2xs max-w-md truncate">
                            {fix.error}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          fix.status === "failed"
                            ? "destructive"
                            : fix.status === "awaiting_approval"
                              ? "warning"
                              : fix.status === "completed"
                                ? "default"
                                : "outline"
                        }
                      >
                        {fix.status.replaceAll("_", " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {fix.attempt}/{fix.maxAttempts} attempts · {fix.turns}/
                      {fix.maxTurns} turns · ${fix.costUsd}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      {timeAgo(fix.createdAt)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {fix.approvedBy ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-muted-foreground text-xs">
              No autonomous fixes started yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
