import { useState } from "react";
import { ConfirmAction } from "@/components/common/confirm-action";
import { Checkbox } from "@/components/ui/checkbox";
import {
  RiArrowRightLine,
  RiCloseCircleLine,
  RiErrorWarningLine,
  RiExternalLinkLine,
  RiEyeLine,
  RiGitBranchLine,
  RiGitPullRequestLine,
  RiRefreshLine,
  RiStopCircleLine,
} from "@remixicon/react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { LogConsole } from "@/components/common/log-console";
import { PageHeader } from "@/components/common/page-header";
import {
  changeStages,
  indexStages,
  PipelineStepper,
} from "@/components/common/pipeline-stepper";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { RunStatusBadge } from "@/components/common/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useActor } from "@/features/identity/actor";
import { useAuthConfig } from "@/features/identity/api";
import { useMergeRun, useRollout } from "@/features/rollout/api";
import { useNow } from "@/hooks/use-now";
import { duration, firstLine, usd } from "@/lib/format";
import { isActive } from "@/lib/run-status";
import type { Run, RunStatus } from "@/lib/types";
import {
  useApproveChange,
  useApprovePlan,
  useCancelRun,
  useRetryRun,
  useRevisePlan,
  useRun,
  useRunEvents,
  useStartPreview,
  useStopPreview,
} from "../api";
import { EditableDiffView } from "../components/editable-diff-view";
import { EditablePlanView } from "../components/editable-plan-view";
import { ReviewView } from "../components/review-view";

type Tab = "plan" | "changes" | "review" | "tests" | "log";

function defaultTab(run: Run): Tab {
  if (run.kind === "index") return "log";
  const byStatus: Partial<Record<RunStatus, Tab>> = {
    awaiting_plan_approval: "plan",
    awaiting_change_approval: "changes",
    pr_opened: "changes",
  };
  return byStatus[run.status] ?? "log";
}

export function RunDetailPage() {
  const { runId = "" } = useParams();
  const run = useRun(runId);
  const { events, connected } = useRunEvents(runId);
  // Keeps the run and step timers counting while the agent is quiet.
  useNow(run.data ? isActive(run.data.status) : false);
  // The tab follows the run's status until the reader picks one for that status.
  const [picked, setPicked] = useState<{ status: RunStatus; tab: Tab } | null>(
    null,
  );

  if (run.isPending) return <LoadingBlock rows={8} />;
  if (run.error) return <ErrorBlock error={run.error} />;
  const data = run.data;
  const tab =
    picked && picked.status === data.status ? picked.tab : defaultTab(data);
  const isChange = data.kind === "change";
  const title = isChange
    ? firstLine(data.prompt, 120)
    : `Index ${data.repo?.fullName ?? "repository"}`;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        crumbs={[
          { label: "Runs", to: "/runs" },
          { label: data.repo?.fullName ?? "repo", to: `/repos/${data.repoId}` },
          ...(data.module
            ? [{ label: data.module.name, to: `/modules/${data.moduleId}` }]
            : []),
          { label: data.id.slice(0, 8) },
        ]}
        title={title}
        meta={
          <>
            <RunStatusBadge status={data.status} />
            {data.branch && (
              <span className="flex items-center gap-1 font-mono">
                <RiGitBranchLine className="size-3.5" />
                {data.branch}
              </span>
            )}
            {data.attempt > 0 && <span>Attempt {data.attempt}</span>}
            <span className="tabular-nums">{usd(data.costUsd)}</span>
            <span className="tabular-nums">
              {duration(
                data.createdAt,
                isActive(data.status) ? null : data.updatedAt,
              )}
            </span>
          </>
        }
        actions={<HeaderActions run={data} />}
      />

      <div className="grid min-h-0 flex-1 grid-cols-[240px_1fr]">
        <aside className="overflow-auto border-r p-5">
          <PipelineStepper
            stages={isChange ? changeStages(data) : indexStages(data)}
          />
          {isChange && data.prompt && (
            <div className="mt-6 border-t pt-4">
              <div className="text-muted-foreground text-3xs font-medium tracking-wider uppercase">
                Request
              </div>
              <p className="mt-1.5 text-xs whitespace-pre-wrap">
                {data.prompt}
              </p>
            </div>
          )}
        </aside>

        <div className="flex min-h-0 min-w-0 flex-col">
          {data.status === "failed" && data.error && (
            <div className="px-6 pt-4">
              <Alert variant="destructive">
                <RiErrorWarningLine />
                <AlertTitle>Run failed</AlertTitle>
                <AlertDescription className="whitespace-pre-wrap">
                  {data.error}
                </AlertDescription>
              </Alert>
            </div>
          )}

          <Tabs
            value={tab}
            onValueChange={(value) =>
              setPicked({ status: data.status, tab: value as Tab })
            }
            className="flex min-h-0 flex-1 flex-col gap-0"
          >
            <div className="border-b px-6 pt-3">
              <TabsList variant="line">
                {isChange && (
                  <TabsTrigger value="plan" disabled={!data.plan}>
                    Plan
                  </TabsTrigger>
                )}
                {isChange && (
                  <TabsTrigger value="changes" disabled={!data.diff}>
                    Changes
                  </TabsTrigger>
                )}
                {isChange && (
                  <TabsTrigger value="review" disabled={!data.checkerVerdict}>
                    Review
                    {data.checkerVerdict && (
                      <Badge
                        variant={
                          data.checkerVerdict.verdict === "approve"
                            ? "success"
                            : "danger"
                        }
                        className="ml-1"
                      >
                        {data.checkerVerdict.verdict}
                      </Badge>
                    )}
                  </TabsTrigger>
                )}
                {isChange && (
                  <TabsTrigger
                    value="tests"
                    disabled={data.verifyPassed === null && !data.verifyOutput}
                  >
                    Tests
                    {data.verifyPassed !== null && (
                      <Badge
                        variant={data.verifyPassed ? "success" : "danger"}
                        className="ml-1"
                      >
                        {data.verifyPassed ? "pass" : "fail"}
                      </Badge>
                    )}
                  </TabsTrigger>
                )}
                <TabsTrigger value="log">Live log</TabsTrigger>
              </TabsList>
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-6">
              {data.plan && (
                <TabsContent value="plan">
                  <EditablePlanView run={data} />
                </TabsContent>
              )}
              {data.diff && (
                <TabsContent value="changes" className="h-full">
                  <EditableDiffView run={data} />
                </TabsContent>
              )}
              {data.checkerVerdict && (
                <TabsContent value="review">
                  <ReviewView verdict={data.checkerVerdict} />
                </TabsContent>
              )}
              <TabsContent value="tests">
                <pre className="code-scroll bg-muted/30 text-2xs max-h-[70vh] overflow-auto border p-3 font-mono leading-5 whitespace-pre-wrap">
                  {data.verifyOutput || "No test output."}
                </pre>
              </TabsContent>
              <TabsContent value="log" className="h-full">
                <LogConsole
                  events={events}
                  connected={connected}
                  className="h-full min-h-[480px]"
                />
              </TabsContent>
            </div>
          </Tabs>

          {isChange && <ActionBar run={data} />}
        </div>
      </div>
    </div>
  );
}

function HeaderActions({ run }: { run: Run }) {
  const cancel = useCancelRun(run.id);
  const retry = useRetryRun(run.id);
  const startPreview = useStartPreview(run.id);
  const stopPreview = useStopPreview(run.id);
  const onError = (error: Error) => toast.error(error.message);
  return (
    <>
      {run.kind === "change" && run.previewStatus === "running" && (
        <>
          {run.previewUrl && (
            <Button
              variant="outline"
              render={
                <a href={run.previewUrl} target="_blank" rel="noreferrer" />
              }
            >
              <RiExternalLinkLine data-icon="inline-start" />
              Open preview
            </Button>
          )}
          <Button
            variant="outline"
            disabled={stopPreview.isPending}
            onClick={() => stopPreview.mutate(undefined, { onError })}
          >
            <RiStopCircleLine data-icon="inline-start" />
            Stop preview
          </Button>
        </>
      )}
      {run.kind === "change" && run.previewStatus !== "running" && (
        <Button
          variant="outline"
          disabled={startPreview.isPending}
          onClick={() => startPreview.mutate({}, { onError })}
        >
          <RiEyeLine data-icon="inline-start" />
          {run.previewStatus === "failed" ? "Retry preview" : "Preview"}
        </Button>
      )}
      {run.prUrl && !run.prUrl.startsWith("local:") && (
        <Button
          render={<a href={run.prUrl} target="_blank" rel="noreferrer" />}
        >
          <RiGitPullRequestLine data-icon="inline-start" />
          View pull request
        </Button>
      )}
      {run.prUrl?.startsWith("local:") && (
        <span className="text-muted-foreground font-mono text-xs">
          Branch ready: {localBranchLabel(run.prUrl)}
        </span>
      )}
      {run.kind === "change" && run.status === "failed" && (
        <Button
          variant="outline"
          disabled={retry.isPending}
          onClick={() =>
            retry.mutate(undefined, { onError: (e) => toast.error(e.message) })
          }
        >
          <RiRefreshLine data-icon="inline-start" />
          Retry
        </Button>
      )}
      {(isActive(run.status) || run.status.startsWith("awaiting")) && (
        <ConfirmAction
          trigger={
            <Button variant="destructive" disabled={cancel.isPending}>
              <RiCloseCircleLine data-icon="inline-start" />
              Cancel
            </Button>
          }
          title="Cancel this run?"
          description="The agent stops and the worktree is kept for inspection."
          confirmLabel="Cancel run"
          destructive
          onConfirm={() =>
            cancel.mutate(undefined, { onError: (e) => toast.error(e.message) })
          }
        />
      )}
    </>
  );
}

/** The one action that fits the run's current state, pinned to the bottom. */
function ActionBar({ run }: { run: Run }) {
  const approvePlan = useApprovePlan(run.id);
  const revisePlan = useRevisePlan(run.id);
  const approveChange = useApproveChange(run.id);
  const [revising, setRevising] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [override, setOverride] = useState(false);
  const [reason, setReason] = useState("");
  const { actor, role } = useActor();
  // The override only exists when four-eyes is on; by default one signed-in person approves.
  const authConfig = useAuthConfig().data;
  const demoMode =
    (authConfig?.demoMode ?? false) && (authConfig?.requireFourEyes ?? false);
  const rollout = useRollout(run.repoId);
  const merge = useMergeRun();
  const onError = (error: Error) => toast.error(error.message);
  const needsReason = demoMode && override && reason.trim().length < 3;
  const approval = () => ({
    approvedBy: actor,
    override: demoMode && override,
    reason: reason.trim() || undefined,
  });
  const identity = (
    <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
      <span>
        Approving as <strong className="text-foreground">{actor}</strong> (
        {role})
      </span>
      {run.requestedBy && (
        <Badge variant="outline">Requested by {run.requestedBy}</Badge>
      )}
      {demoMode && (
        <label className="flex items-center gap-1">
          <Checkbox
            checked={override}
            onCheckedChange={(checked) => setOverride(checked)}
          />
          Override four-eyes
        </label>
      )}
      {demoMode && override && (
        <Input
          aria-label="Override reason"
          className="h-7 w-52"
          placeholder="Reason for override"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      )}
    </div>
  );

  if (run.status === "awaiting_plan_approval") {
    return (
      <div className="bg-card border-t px-6 py-3">
        {!revising ? identity : null}
        {revising ? (
          <div className="flex flex-col gap-2">
            <Textarea
              autoFocus
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
              placeholder="What should the plan do differently?"
              className="min-h-20"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRevising(false)}>
                Back
              </Button>
              <Button
                disabled={feedback.trim().length < 3 || revisePlan.isPending}
                onClick={() =>
                  revisePlan.mutate(
                    { feedback: feedback.trim() },
                    {
                      onSuccess: () => {
                        setRevising(false);
                        setFeedback("");
                      },
                      onError,
                    },
                  )
                }
              >
                {revisePlan.isPending && <Spinner />}
                Send back to planner
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground text-xs">
              Approving lets the maker write code on{" "}
              <span className="font-mono">{run.branch}</span>. Nothing touches{" "}
              <span className="font-mono">
                {run.baseBranch ?? run.repo?.workingBranch ?? "main"}
              </span>
              .
              {run.baseBranch && run.baseBranch !== run.repo?.workingBranch && (
                <>
                  {" "}
                  Planned from the catalog indexed on{" "}
                  <span className="font-mono">{run.repo?.workingBranch}</span>.
                </>
              )}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setRevising(true)}>
                Request changes
              </Button>
              <Button
                disabled={approvePlan.isPending || needsReason}
                onClick={() => approvePlan.mutate(approval(), { onError })}
              >
                {approvePlan.isPending && <Spinner />}
                Approve plan
                <RiArrowRightLine data-icon="inline-end" />
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (run.status === "awaiting_change_approval") {
    return (
      <div className="bg-card flex flex-col gap-2 border-t px-6 py-3">
        {identity}
        <div className="flex items-center justify-between gap-4">
          <span className="text-muted-foreground text-xs">
            Checker approved
            {run.verifyPassed === null
              ? ""
              : run.verifyPassed
                ? " and tests passed"
                : ""}
            . Approving pushes <span className="font-mono">{run.branch}</span>{" "}
            and opens a pull request.
          </span>
          <Button
            disabled={approveChange.isPending || needsReason}
            onClick={() => approveChange.mutate(approval(), { onError })}
          >
            {approveChange.isPending && <Spinner />}
            <RiGitPullRequestLine data-icon="inline-start" />
            Approve & open PR
          </Button>
        </div>
      </div>
    );
  }

  if (run.status === "pr_opened" && run.prUrl?.startsWith("local:")) {
    return (
      <div className="bg-card flex items-center border-t px-6 py-3">
        <span className="text-muted-foreground text-xs">
          Local only, no pull request. Branch{" "}
          <span className="font-mono">{localBranchLabel(run.prUrl)}</span> is
          ready to review and merge in your folder.
        </span>
      </div>
    );
  }

  if (run.status === "pr_opened" && run.prUrl) {
    return (
      <div className="bg-card flex flex-wrap items-center justify-between gap-3 border-t px-6 py-3">
        <span className="text-muted-foreground text-xs">
          {run.prMergedAt
            ? `Merge recorded ${new Date(run.prMergedAt).toLocaleString()}.`
            : rollout.data?.enabled
              ? "Record the merge to start the automatic rollout."
              : "Pull request is open. A person merges it."}
        </span>
        <div className="flex gap-2">
          {rollout.data?.enabled && !run.prMergedAt && (
            <Button
              disabled={merge.isPending}
              onClick={() =>
                merge.mutate(
                  { runId: run.id, actor },
                  {
                    onSuccess: () =>
                      toast.success("Merge recorded — rolling out"),
                    onError,
                  },
                )
              }
            >
              {merge.isPending ? <Spinner /> : null}
              <RiGitPullRequestLine data-icon="inline-start" />
              Record merge &amp; roll out
            </Button>
          )}
          <Button
            variant="outline"
            render={<a href={run.prUrl} target="_blank" rel="noreferrer" />}
          >
            <RiExternalLinkLine data-icon="inline-start" />
            Open on GitHub
          </Button>
        </div>
      </div>
    );
  }

  if (run.status === "failed" || run.status === "cancelled") {
    return (
      <div className="bg-card text-muted-foreground flex items-center justify-between gap-4 border-t px-6 py-3 text-xs">
        <span>
          {run.status === "failed"
            ? "The run stopped."
            : "The run was cancelled."}
        </span>
        {run.repo && (
          <Link className="underline" to={`/repos/${run.repoId}`}>
            Back to {run.repo.fullName}
          </Link>
        )}
      </div>
    );
  }

  return null;
}

/** `local:/path/to/repo#gantry/abc123` → "gantry/abc123 in /path/to/repo". */
function localBranchLabel(prUrl: string) {
  const [path, branch] = prUrl.slice("local:".length).split("#");
  return `${branch} in ${path}`;
}
