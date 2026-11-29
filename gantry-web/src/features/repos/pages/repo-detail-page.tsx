import {
  RiDownloadLine,
  RiErrorWarningLine,
  RiExternalLinkLine,
  RiGitBranchLine,
  RiRefreshLine,
  RiShareForwardLine,
  RiStackLine,
} from "@remixicon/react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";

import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import {
  HealthBadge,
  HealthBar,
  RepoStatusBadge,
} from "@/components/common/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

import { Button } from "@/components/ui/button";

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

import { useModules } from "@/features/modules/api";
import { AuditPage } from "@/features/audit/pages/audit-page";
import { SecurityGateBadge } from "@/features/security/components/security-gate";

import { SecurityPage } from "@/features/security/pages/security-page";
import { RunsTable } from "@/features/runs/components/runs-table";
import { useRuns } from "@/features/runs/api";
import { RolloutPanel } from "@/features/rollout/components/rollout-panel";
import { RequirementsPanel } from "@/features/requirements/components/requirements-panel";
import { ApiRegistryPanel } from "@/features/api-registry/components/api-registry-panel";
import { TestsPanel } from "@/features/tests/components/tests-panel";
import { shortSha, timeAgo } from "@/lib/format";
import type { ModuleHealth } from "@/lib/types";
import { useReindexRepo, useRepo, useShareRepo } from "../api";
import { IndexProgress } from "../components/index-progress";
import { DeployPanel } from "../components/deploy-panel";
import { RunConfigForm } from "../components/run-config-form";
import { BranchSwitcher } from "../components/branch-switcher";
import { DeleteRepoButton } from "../components/delete-repo-button";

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
            <DeleteRepoButton repo={data} />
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
        {busy && latestIndex && <IndexProgress runId={latestIndex.id} />}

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
