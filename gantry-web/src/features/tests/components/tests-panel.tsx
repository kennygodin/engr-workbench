import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  RiCheckLine,
  RiPlayLine,
  RiRefreshLine,
  RiTestTubeLine,
} from "@remixicon/react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { shortSha, timeAgo } from "@/lib/format";
import type { Repo } from "@/lib/types";
import {
  useAcceptTestBaseline,
  useConfigureTestSchedule,
  useStartTestRun,
  useTestOverview,
  useTestRun,
} from "../api";

/** Full-suite run history, acceptance of a baseline and the per-run diff (P14). */
export function TestsPanel({ repo }: { repo: Repo }) {
  const overview = useTestOverview(repo.id);
  const { actor } = useActor();
  const configure = useConfigureTestSchedule(repo.id);
  const start = useStartTestRun(repo.id);
  const accept = useAcceptTestBaseline(repo.id);
  const [enabled, setEnabled] = useState(repo.testScheduleEnabled);
  const [interval, setInterval] = useState(
    repo.testScheduleIntervalMinutes || 1440,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const data = overview.data;
  const selected =
    data?.runs.find((run) => run.id === selectedId) ?? data?.runs[0] ?? null;
  const runDetail = useTestRun(repo.id, selected?.id ?? null);

  if (overview.isPending) return <LoadingBlock rows={4} />;
  if (overview.error) return <ErrorBlock error={overview.error} />;
  if (!data) return <LoadingBlock rows={4} />;

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Scheduled full-suite runs</CardTitle>
          <CardDescription>
            Runs the repo&apos;s test command in a fresh clone, parses the
            result and compares it with the accepted baseline. Scheduling is
            ticked by the worker; this repo opts in with its own interval.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <code className="text-xs break-all">
            {repo.testCommand ?? "No test command configured under Run config"}
          </code>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                aria-label="Enable scheduled test runs"

                checked={enabled}
                onCheckedChange={(checked) => setEnabled(checked)}
              />
              Enable scheduled runs
            </label>
            <div className="flex items-center gap-2">
              <Label htmlFor="testInterval">Interval (minutes)</Label>
              <Input
                id="testInterval"
                className="h-8 w-24"
                type="number"
                min={5}
                value={interval}
                onChange={(event) => setInterval(Number(event.target.value))}
              />
            </div>
            <Button
              variant="outline"
              disabled={configure.isPending}
              onClick={() =>
                configure.mutate(
                  {
                    enabled,
                    intervalMinutes: interval,
                    command: repo.testCommand,
                  },
                  {
                    onSuccess: () => toast.success("Test schedule saved"),
                    onError: (error) => toast.error(error.message),
                  },
                )
              }
            >
              {configure.isPending ? (
                <Spinner />
              ) : (
                <RiCheckLine data-icon="inline-start" />
              )}
              Save schedule
            </Button>
            <Button
              disabled={!repo.testCommand || start.isPending}
              onClick={() =>
                start.mutate(actor, {
                  onSuccess: () => toast.success("Test run queued"),
                  onError: (error) => toast.error(error.message),
                })
              }
            >
              {start.isPending ? (
                <Spinner />
              ) : (
                <RiPlayLine data-icon="inline-start" />
              )}
              Run tests now
            </Button>
          </div>
          <div className="text-muted-foreground flex flex-wrap gap-3 text-xs">
            <span>Last: {timeAgo(data.schedule.lastTestAt)}</span>
            {data.schedule.lastTestStatus && (
              <Badge variant="outline">{data.schedule.lastTestStatus}</Badge>
            )}
            <span>Acting as {actor}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Regression baseline</CardTitle>
          <CardDescription>
            Pick any finished run below as the comparison point. Drops in
            coverage, extra failures and newly failing test names are flagged on
            every later run.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          {data.baseline ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={verdictVariant(data.latestDiff.verdict)}>
                  {data.latestDiff.verdict}
                </Badge>
                <span>{data.latestDiff.summary}</span>
              </div>
              <div className="text-muted-foreground flex flex-wrap gap-4 text-xs">
                <span>
                  Coverage {formatPercent(data.baseline.coveragePercent)}
                </span>
                <span>
                  {data.baseline.testsPassed ?? 0}/
                  {data.baseline.testsTotal ?? 0} passed
                </span>
                <span>SHA {shortSha(data.baseline.sha)}</span>
                <span>Accepted by {data.baseline.actor}</span>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground text-xs">
              No baseline yet — run the suite and accept a result.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Run history</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {data.runs.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right">Tests</TableHead>
                  <TableHead className="text-right">Coverage</TableHead>
                  <TableHead>SHA</TableHead>
                  <TableHead className="text-right">Duration</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.runs.map((run) => (
                  <TableRow
                    key={run.id}
                    className={
                      selected?.id === run.id
                        ? "bg-muted/40 cursor-pointer"
                        : "cursor-pointer"
                    }
                    onClick={() => setSelectedId(run.id)}
                  >
                    <TableCell className="whitespace-nowrap">
                      {timeAgo(run.createdAt)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(run.status)}>
                        {run.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{run.trigger}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {run.testsPassed ?? 0}/{run.testsTotal ?? 0}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatPercent(run.coveragePercent)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {shortSha(run.sha)}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatDuration(run.durationMs)}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={
                          !["passed", "failed"].includes(run.status) ||
                          accept.isPending
                        }
                        onClick={(event) => {
                          event.stopPropagation();
                          accept.mutate(
                            { runId: run.id, actor },
                            {
                              onSuccess: () =>
                                toast.success("Baseline accepted"),
                              onError: (error) => toast.error(error.message),
                            },
                          );
                        }}
                      >
                        Set baseline
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState
              icon={<RiTestTubeLine />}
              title="No test runs yet"
              description="Queue a run to record coverage and failures over time."
            />
          )}

          {selected && (
            <div className="flex flex-col gap-2">
              <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                <RiRefreshLine className="size-3.5" />
                <span>Selected run {selected.id.slice(0, 8)}</span>
                <code className="break-all">{selected.command}</code>
                {selected.error && (
                  <Badge variant="destructive">{selected.error}</Badge>
                )}
              </div>
              {runDetail.data && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant={verdictVariant(runDetail.data.diff.verdict)}>
                    {runDetail.data.diff.verdict}
                  </Badge>
                  <span>{runDetail.data.diff.summary}</span>
                </div>
              )}
              {selected.failingTests.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {selected.failingTests.map((name) => (
                    <Badge key={name} variant="destructive">
                      {name}
                    </Badge>
                  ))}
                </div>
              )}
              <pre className="bg-muted text-3xs max-h-64 overflow-auto rounded p-2 font-mono whitespace-pre-wrap">
                {selected.output || "No output captured."}
              </pre>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function formatPercent(value: number | null) {
  return value === null ? "—" : `${value.toFixed(1)}%`;
}

function formatDuration(ms: number | null) {
  if (ms === null) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;
}

type BadgeVariant = "default" | "destructive" | "warning" | "outline";

function statusVariant(status: string): BadgeVariant {
  if (status === "passed") return "default";
  if (status === "failed" || status === "error") return "destructive";
  return "warning";
}

function verdictVariant(verdict: string): BadgeVariant {
  if (verdict === "regressed") return "destructive";
  if (verdict === "improved") return "default";
  return "outline";
}
