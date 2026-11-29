import { useState } from "react";
import { ConfirmAction } from "@/components/common/confirm-action";
import { Checkbox } from "@/components/ui/checkbox";
import {
  RiDownloadLine,
  RiErrorWarningLine,
  RiExternalLinkLine,
  RiGitBranchLine,
  RiRefreshLine,
  RiShareForwardLine,
  RiStackLine,
} from "@remixicon/react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { BranchSelect } from "@/components/branch-select";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import {
  HealthBadge,
  HealthBar,
  RepoStatusBadge,
} from "@/components/common/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ActivityList } from "@/features/activity/components/activity-list";
import { AutonomyPanel } from "@/features/autonomy/components/autonomy-panel";
import { AlertsPanel } from "@/features/alerts/components/alerts-panel";
import { useActor } from "@/features/identity/actor";
import { useAuthConfig } from "@/features/identity/api";
import { useModules } from "@/features/modules/api";
import { AuditPage } from "@/features/audit/pages/audit-page";
import {
  SecurityGateBadge,
  SecurityGateBanner,
} from "@/features/security/components/security-gate";
import { useSecurityGate } from "@/features/security/api";
import { SecurityPage } from "@/features/security/pages/security-page";
import { RunsTable } from "@/features/runs/components/runs-table";
import { useRuns } from "@/features/runs/api";
import { RolloutPanel } from "@/features/rollout/components/rollout-panel";
import { RequirementsPanel } from "@/features/requirements/components/requirements-panel";
import { ApiRegistryPanel } from "@/features/api-registry/components/api-registry-panel";
import { TestsPanel } from "@/features/tests/components/tests-panel";
import { shortSha, timeAgo } from "@/lib/format";
import type { Deployment, ModuleHealth, Repo } from "@/lib/types";
import {
  useDeployments,
  useDeployRepo,
  useReindexRepo,
  useRollbackRepo,
  useRepo,
  useShareRepo,
  useRepoBranches,
  useSwitchBranch,
  useUpdateRunConfig,
  type RunConfig,
} from "../api";

export function RepoDetailPage() {
  const { repoId = "" } = useParams();
  const repo = useRepo(repoId);
  const modules = useModules(repoId);
  const runs = useRuns({ repoId });
  const reindex = useReindexRepo(repoId);
  const share = useShareRepo(repoId);
  const navigate = useNavigate();

  if (repo.isPending) return <LoadingBlock rows={6} />;
  if (repo.error) return <ErrorBlock error={repo.error} />;
  const data = repo.data;
  const busy = ["pending", "cloning", "indexing"].includes(data.status);
  const counts = (modules.data ?? []).reduce(
    (acc, m) => ({ ...acc, [m.health]: acc[m.health] + 1 }),
    { good: 0, warning: 0, critical: 0, unknown: 0 } as Record<
      ModuleHealth,
      number
    >,
  );
  const latestIndex = data.runs?.find((run) => run.kind === "index");

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Repositories", to: "/repos" },
          { label: data.fullName },
        ]}
        title={<span className="font-mono">{data.fullName}</span>}
        meta={
          <>
            <RepoStatusBadge status={data.status} />
            <SecurityGateBadge repoId={data.id} />
            <span className="flex items-center gap-1">
              <RiGitBranchLine className="size-3.5" />
              {data.workingBranch}@{shortSha(data.lastIndexedSha)}
            </span>
            <BranchSwitcher repoId={data.id} current={data.workingBranch} />
            <span className="flex items-center gap-1">
              <RiStackLine className="size-3.5" />
              {[data.language, ...data.frameworks]
                .filter(Boolean)
                .join(" · ") || "Unknown stack"}
            </span>
            <span>Indexed {timeAgo(data.lastIndexedAt)}</span>
          </>
        }
        actions={
          <>
            {!data.localOnly && (
              <Button
                variant="outline"
                render={<a href={data.url} target="_blank" rel="noreferrer" />}
              >
                <RiExternalLinkLine data-icon="inline-start" />
                GitHub
              </Button>
            )}
            <Button
              variant="outline"
              render={<a href={`/api/v1/repos/${data.id}/export`} download />}
            >
              <RiDownloadLine data-icon="inline-start" />
              Export JSON
            </Button>
            <Button
              variant="outline"
              disabled={share.isPending}
              onClick={() =>
                share.mutate(undefined, {
                  onSuccess: ({ url }) => {
                    void navigator.clipboard
                      .writeText(`${window.location.origin}${url}`)
                      .then(() => toast.success("Share link copied"));
                  },
                  onError: (error) => toast.error(error.message),
                })
              }
            >
              <RiShareForwardLine data-icon="inline-start" />
              Share
            </Button>
            <Button
              variant="outline"
              disabled={busy || reindex.isPending}
              onClick={() =>
                reindex.mutate(undefined, {
                  onSuccess: () => toast.success("Re-indexing started"),
                  onError: (error) => toast.error(error.message),
                })
              }
            >
              {busy ? <Spinner /> : <RiRefreshLine data-icon="inline-start" />}
              {busy ? "Indexing…" : "Re-index"}
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-4 p-6">
        {data.status === "failed" && (
          <Alert variant="destructive">
            <RiErrorWarningLine />
            <AlertTitle>Indexing failed</AlertTitle>
            <AlertDescription>{data.error}</AlertDescription>
          </Alert>
        )}
        {busy && latestIndex && (
          <Alert>
            <Spinner />
            <AlertTitle>Mapping this repository</AlertTitle>
            <AlertDescription>
              An agent is reading the code and grouping it into modules.{" "}
              <Link className="underline" to={`/runs/${latestIndex.id}`}>
                Watch the live log
              </Link>
            </AlertDescription>
          </Alert>
        )}

        <Tabs defaultValue="modules">
          <TabsList variant="line">
            <TabsTrigger value="modules">
              Modules {modules.data ? `(${modules.data.length})` : ""}
            </TabsTrigger>
            <TabsTrigger value="requirements">Requirements</TabsTrigger>
            <TabsTrigger value="apis">APIs</TabsTrigger>
            <TabsTrigger value="runs">Runs</TabsTrigger>
            <TabsTrigger value="tests">Tests</TabsTrigger>
            <TabsTrigger value="autonomy">Recommendations</TabsTrigger>
            <TabsTrigger value="audit">Audit</TabsTrigger>
            <TabsTrigger value="security">Security</TabsTrigger>
            <TabsTrigger value="alerts">Alerts</TabsTrigger>
            <TabsTrigger value="deploy">Deploy</TabsTrigger>
            <TabsTrigger value="rollout">Rollout</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
            <TabsTrigger value="config">Run config</TabsTrigger>
          </TabsList>

          <TabsContent value="modules" className="pt-4">
            {modules.data && modules.data.length > 0 ? (
              <div className="flex flex-col gap-3">
                <div className="text-muted-foreground flex items-center gap-3 text-xs">
                  <HealthBar counts={counts} />
                  {counts.good} healthy · {counts.warning} need work ·{" "}
                  {counts.critical} critical
                </div>
                <div className="border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Module</TableHead>
                        <TableHead>Health</TableHead>
                        <TableHead className="text-right">Features</TableHead>
                        <TableHead className="text-right">Endpoints</TableHead>
                        <TableHead className="text-right">Tests</TableHead>
                        <TableHead className="text-right">Stories</TableHead>
                        <TableHead className="text-right">Criteria</TableHead>
                        <TableHead className="text-right">Screens</TableHead>
                        <TableHead>Paths</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {modules.data.map((module) => (
                        <TableRow
                          key={module.id}
                          className="cursor-pointer"
                          onClick={() => navigate(`/modules/${module.id}`)}
                        >
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="font-medium">{module.name}</span>
                              <span className="text-muted-foreground text-2xs max-w-[420px] truncate">
                                {module.summary}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <HealthBadge health={module.health} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {module.features.length}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {module.endpoints.length}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {module.testFiles.length}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {module.userStories?.length ?? 0}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {module.acceptanceCriteria?.length ?? 0}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {module.screens?.length ?? 0}
                          </TableCell>
                          <TableCell className="text-muted-foreground text-2xs max-w-[260px] truncate font-mono">
                            {module.paths.join(", ")}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<RiStackLine />}
                title={busy ? "Mapping modules…" : "No modules yet"}
                description={
                  busy
                    ? "They will appear here when indexing finishes."
                    : "Re-index the repository to map its modules."
                }
              />
            )}
          </TabsContent>

          <TabsContent value="requirements" className="pt-4">
            <RequirementsPanel repo={data} />
          </TabsContent>

          <TabsContent value="apis" className="pt-4">
            <ApiRegistryPanel repo={data} />
          </TabsContent>

          <TabsContent value="runs" className="pt-4">
            {runs.data && runs.data.length > 0 ? (
              <div className="border">
                <RunsTable runs={runs.data} showRepo={false} />
              </div>
            ) : (
              <EmptyState icon={<RiRefreshLine />} title="No runs yet" />
            )}
          </TabsContent>

          <TabsContent value="tests" className="pt-4">
            <TestsPanel repo={data} />
          </TabsContent>

          <TabsContent value="autonomy" className="pt-4">
            <AutonomyPanel repo={data} />
          </TabsContent>

          <TabsContent value="audit" className="pt-4">
            <AuditPage />
          </TabsContent>

          <TabsContent value="security" className="pt-4">
            <SecurityPage />
          </TabsContent>

          <TabsContent value="alerts" className="pt-4">
            <AlertsPanel repoId={data.id} />
          </TabsContent>

          <TabsContent value="deploy" className="pt-4">
            <DeployPanel repo={data} />
          </TabsContent>

          <TabsContent value="rollout" className="pt-4">
            <RolloutPanel key={data.updatedAt} repo={data} />
          </TabsContent>

          <TabsContent value="activity" className="pt-4">
            <ActivityList repoId={data.id} />
          </TabsContent>

          <TabsContent value="config" className="pt-4">
            <RunConfigForm key={data.updatedAt} repo={data} />
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}

/** Manual deploy, recorded rollouts and four-eyes rollbacks (P8/P10). */
function DeployPanel({ repo }: { repo: Repo }) {
  const deploy = useDeployRepo(repo.id);
  const deployments = useDeployments(repo.id);
  const rollback = useRollbackRepo(repo.id);
  const gate = useSecurityGate(repo.id);
  const { actor, role } = useActor();
  // The override only exists when four-eyes is on; by default one signed-in person approves.
  const authConfig = useAuthConfig().data;
  const demoMode =
    (authConfig?.demoMode ?? false) && (authConfig?.requireFourEyes ?? false);
  const [override, setOverride] = useState(false);
  const [reason, setReason] = useState("");
  const status = repo.lastDeployStatus;
  const needsReason = demoMode && override && reason.trim().length < 3;

  const rollbackInput = () => ({
    actor,
    approvedBy: actor,
    override: demoMode && override,
    reason: reason.trim() || undefined,
  });

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <SecurityGateBanner repoId={repo.id} />
      <Card>
        <CardHeader>
          <CardTitle>Deploy</CardTitle>
          <CardDescription>
            Runs the deploy command from the repo&apos;s clone and records the
            result. Set the command under &quot;Run config&quot;.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <code className="text-xs break-all">
            {repo.deployCommand ?? "No deploy command configured"}
          </code>
          <div className="text-muted-foreground flex items-center gap-2 text-xs">
            {status ? (
              <>
                <Badge
                  variant={
                    status === "ok"
                      ? "default"
                      : status === "running"
                        ? "warning"
                        : "destructive"
                  }
                >
                  {status}
                </Badge>
                {repo.deployEnvironment && (
                  <Badge variant="outline">{repo.deployEnvironment}</Badge>
                )}
                {repo.lastDeployAt && <span>{timeAgo(repo.lastDeployAt)}</span>}
              </>
            ) : (
              <span>Never deployed</span>
            )}
          </div>
          {repo.lastDeployOutput && (
            <pre className="bg-muted text-3xs max-h-48 overflow-auto rounded p-2 font-mono whitespace-pre-wrap">
              {repo.lastDeployOutput}
            </pre>
          )}
          <ConfirmAction
            trigger={
              <Button
                className="self-start"
                disabled={
                  !repo.deployCommand ||
                  deploy.isPending ||
                  gate.data?.allowed === false
                }
              >
                {deploy.isPending ? <Spinner /> : null}
                Deploy now
              </Button>
            }
            title="Deploy now?"
            description="This runs the configured deploy command on the current build."
            confirmLabel="Deploy"
            onConfirm={() =>
              deploy.mutate(
                { actor },
                {
                  onSuccess: () => toast.success("Deploy started"),
                  onError: (error) => toast.error(error.message),
                },
              )
            }
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Deployment history</CardTitle>
          <CardDescription>
            Every rollout is recorded with its SHA and actor. Roll back a
            successful deployment with the configured command; the approver must
            be a different identity unless an override is recorded.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
            <span>Rollback command:</span>
            <code className="break-all">
              {repo.rollbackCommand ?? "Not configured under Run config"}
            </code>
          </div>
          <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
            <span>
              Approving as <strong className="text-foreground">{actor}</strong>{" "}
              ({role})
            </span>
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
          {deployments.data?.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>SHA</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {deployments.data.map((item: Deployment) => (
                  <TableRow key={item.id}>
                    <TableCell className="whitespace-nowrap">
                      {timeAgo(item.createdAt)}
                    </TableCell>
                    <TableCell>{item.kind}</TableCell>
                    <TableCell>
                      <Badge
                        variant={item.status === "ok" ? "default" : "outline"}
                      >
                        {item.status}
                      </Badge>
                      {item.override && (
                        <Badge variant="warning">override</Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {shortSha(item.sha)}
                    </TableCell>
                    <TableCell>{item.actor}</TableCell>
                    <TableCell>
                      {item.kind === "deploy" &&
                        item.status === "ok" &&
                        !item.rolledBackAt && (
                          <ConfirmAction
                            trigger={
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={
                                  !repo.rollbackCommand ||
                                  rollback.isPending ||
                                  needsReason ||
                                  gate.data?.allowed === false
                                }
                              >
                                Roll back
                              </Button>
                            }
                            title="Roll back this deployment?"
                            description="This runs the rollback command and marks the deployment as rolled back."
                            confirmLabel="Roll back"
                            destructive
                            onConfirm={() =>
                              rollback.mutate(
                                {
                                  deploymentId: item.id,
                                  input: rollbackInput(),
                                },
                                {
                                  onSuccess: () =>
                                    toast.success("Rollback started"),
                                  onError: (error) =>
                                    toast.error(error.message),
                                },
                              )
                            }
                          />
                        )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-muted-foreground text-xs">
              No deployments recorded yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function RunConfigForm({ repo }: { repo: Repo }) {
  const update = useUpdateRunConfig(repo.id);
  const [config, setConfig] = useState<RunConfig>({
    installCommand: repo.installCommand,
    buildCommand: repo.buildCommand,
    testCommand: repo.testCommand,
    deployCommand: repo.deployCommand,
    deployEnvironment: repo.deployEnvironment,
    rollbackCommand: repo.rollbackCommand,
    previewCommand: repo.previewCommand,
    previewPort: repo.previewPort,
    runtimeCheckUrl: repo.runtimeCheckUrl,
    runtimeCheckEnabled: repo.runtimeCheckEnabled,
  });
  const field = (
    key: Exclude<keyof RunConfig, "previewPort" | "runtimeCheckEnabled">,
    label: string,
    hint: string,
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={key}>{label}</Label>
      <Input
        id={key}
        className="font-mono"
        value={config[key] ?? ""}
        placeholder="Not set"
        onChange={(event) =>
          setConfig({ ...config, [key]: event.target.value || null })
        }
      />
      <span className="text-muted-foreground text-2xs">{hint}</span>
    </div>
  );

  return (
    <form
      className="flex max-w-xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate(config, {
          onSuccess: () => toast.success("Run config saved"),
          onError: (error) => toast.error(error.message),
        });
      }}
    >
      <p className="text-muted-foreground text-xs">
        Detected by the indexer. Gantry runs these in each change's worktree to
        verify it before you review.
      </p>
      {field("installCommand", "Install", "Runs first, e.g. bun install")}
      {field("buildCommand", "Build", "Used when there is no test command")}
      {field(
        "testCommand",
        "Test",
        "Must exit 0 for a change to pass verification",
      )}
      {field(
        "deployCommand",
        "Deploy command",
        "Runs after the PR is opened, e.g. gh api repos/:owner/:repo/deployments",
      )}
      {field(
        "deployEnvironment",
        "Deploy environment",
        "e.g. production or staging, recorded with the deploy",
      )}
      {field(
        "rollbackCommand",
        "Rollback command",
        "Reverses a deploy; $GANTRY_SHA is the target, $GANTRY_PREVIOUS_SHA the current commit",
      )}
      {field(
        "previewCommand",
        "Preview command",
        "Serves a change worktree, e.g. npm run dev -- --host 0.0.0.0; $PORT is set",
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="previewPort">Preview port</Label>
        <Input
          id="previewPort"
          className="font-mono"
          value={config.previewPort ?? ""}
          placeholder="Auto"
          onChange={(event) =>
            setConfig({
              ...config,
              previewPort: event.target.value
                ? Number(event.target.value)
                : null,
            })
          }
        />
        <span className="text-muted-foreground text-2xs">
          Optional fixed port; leave blank to pick a free one
        </span>
      </div>
      {field(
        "runtimeCheckUrl",
        "Runtime check URL",
        "Checked live; defaults to healthCheckUrl when blank",
      )}
      <div className="flex items-center gap-2">
        <Checkbox
          id="runtimeCheckEnabled"

          checked={config.runtimeCheckEnabled}
          onCheckedChange={(checked) =>
            setConfig({ ...config, runtimeCheckEnabled: checked })
          }
        />
        <Label htmlFor="runtimeCheckEnabled">
          Enable scheduled runtime checks
        </Label>
      </div>
      <div>
        <Button type="submit" disabled={update.isPending}>
          {update.isPending && <Spinner />}
          Save
        </Button>
      </div>
    </form>
  );
}

/** Change the branch Gantry works on. Switching re-indexes the repo on the new branch. */
function BranchSwitcher({
  repoId,
  current,
}: {
  repoId: string;
  current: string;
}) {
  const branches = useRepoBranches(repoId);
  const switchBranch = useSwitchBranch(repoId);
  const [picked, setPicked] = useState<string | null>(null);
  const value = picked ?? current;
  return (
    <span className="flex items-center gap-1.5">
      <BranchSelect
        value={value}
        branches={branches.data?.branches}
        loading={branches.isPending}
        onChange={setPicked}
        disabled={switchBranch.isPending}
      />
      {value !== current && (
        <Button
          size="xs"
          disabled={switchBranch.isPending}
          onClick={() =>
            switchBranch.mutate(value, {
              onSuccess: () => {
                setPicked(null);
                toast.success(`Re-indexing on ${value}`);
              },
              onError: (error) => toast.error(error.message),
            })
          }
        >
          Switch and re-index
        </Button>
      )}
    </span>
  );
}
