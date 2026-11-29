import { RiFlashlightLine, RiPulseLine, RiRefreshLine } from "@remixicon/react";
import { useNavigate, useParams } from "react-router";

import { toast } from "sonner";

import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { HealthBadge } from "@/components/common/status-badge";

import { Button } from "@/components/ui/button";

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
import { RunsTable } from "@/features/runs/components/runs-table";
import { useRuns } from "@/features/runs/api";

import { useModule, useRebuildModule } from "../api";
import { ACTOR } from "../actor";
import { StoriesPanel } from "../components/stories-panel";
import { VersionsPanel } from "../components/versions-panel";
import {
  EditableEndpointRow,
  EditableFeature,
} from "../components/editable-feature";
import { TestsPanel } from "../components/module-tests-panel";
import {
  FunctionUpdateCard,
  RequestChangeCard,
} from "../components/request-change-card";

export function ModuleDetailPage() {
  const { moduleId = "" } = useParams();
  const module = useModule(moduleId);
  const runs = useRuns({ moduleId });
  const rebuild = useRebuildModule(module.data?.repoId ?? "");
  const navigate = useNavigate();

  if (module.isPending) return <LoadingBlock rows={6} />;
  if (module.error) return <ErrorBlock error={module.error} />;
  const data = module.data;
  const repo = data.repo;

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Repositories", to: "/repos" },
          {
            label: repo?.fullName ?? "Repository",
            to: `/repos/${data.repoId}`,
          },
          { label: data.name },
        ]}
        title={data.name}
        description={data.summary}
        meta={
          <>
            <HealthBadge health={data.health} />
            {data.healthNote && <span>{data.healthNote}</span>}
          </>
        }
        actions={
          <Button
            variant="outline"
            disabled={rebuild.isPending}
            onClick={() =>
              rebuild.mutate(
                { id: data.id, actor: ACTOR },
                {
                  onSuccess: (run) => navigate(`/runs/${run.id}`),
                  onError: (error) => toast.error(error.message),
                },
              )
            }
          >
            <RiRefreshLine data-icon="inline-start" />
            Rebuild module
          </Button>
        }
      />

      <div className="grid gap-6 p-6 xl:grid-cols-[1fr_360px]">
        <Tabs defaultValue="features" className="min-w-0">
          <TabsList variant="line">
            <TabsTrigger value="features">
              Features ({data.features.length})
            </TabsTrigger>
            <TabsTrigger value="endpoints">
              Endpoints ({data.endpoints.length})
            </TabsTrigger>
            <TabsTrigger value="screens">
              Screens ({data.screens?.length ?? 0})
            </TabsTrigger>
            <TabsTrigger value="stories">Stories & criteria</TabsTrigger>
            <TabsTrigger value="versions">Versions</TabsTrigger>
            <TabsTrigger value="files">Files & tests</TabsTrigger>
            <TabsTrigger value="cases">
              Test cases ({data.testCases?.length ?? 0})
            </TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
            <TabsTrigger value="runs">Runs</TabsTrigger>
          </TabsList>

          <TabsContent value="features" className="flex flex-col gap-3 pt-4">
            {data.features.map((feature) => (
              <EditableFeature
                key={feature.id}
                feature={feature}
                moduleId={data.id}
                repoId={data.repoId}
              />
            ))}
            {data.features.length === 0 && (
              <EmptyState
                icon={<RiFlashlightLine />}
                title="No features yet"
                description="Re-index this repository to capture features."
              />
            )}
          </TabsContent>

          <TabsContent value="endpoints" className="pt-4">
            {data.endpoints.length ? (
              <div className="border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-32">Method</TableHead>
                      <TableHead className="w-64">Path</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="w-24" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.endpoints.map((endpoint) => (
                      <EditableEndpointRow
                        key={endpoint.id}
                        endpoint={endpoint}
                        moduleId={data.id}
                      />
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <EmptyState
                icon={<RiFlashlightLine />}
                title="No endpoints yet"
              />
            )}
          </TabsContent>

          <TabsContent value="screens" className="pt-4">
            {data.screens?.length ? (
              <div className="border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Screen</TableHead>
                      <TableHead>Path</TableHead>
                      <TableHead>Description</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.screens.map((screen) => (
                      <TableRow key={screen.id}>
                        <TableCell className="font-medium">
                          {screen.title ?? screen.name}
                        </TableCell>
                        <TableCell className="text-2xs font-mono">
                          {screen.path}
                        </TableCell>
                        <TableCell className="text-muted-foreground whitespace-normal">
                          {screen.description ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <EmptyState
                icon={<RiFlashlightLine />}
                title="No screens yet"
                description="Re-index this repository to capture screens."
              />
            )}
          </TabsContent>

          <TabsContent value="stories" className="pt-4">
            <StoriesPanel module={data} />
          </TabsContent>

          <TabsContent value="versions" className="pt-4">
            <VersionsPanel module={data} />
          </TabsContent>

          <TabsContent value="files" className="grid gap-4 pt-4 md:grid-cols-2">
            <PathList title="Paths" items={data.paths} />
            <PathList
              title="Tests"
              items={data.testFiles}
              empty="No tests cover this module"
            />
          </TabsContent>

          <TabsContent value="cases" className="pt-4">
            <TestsPanel module={data} />
          </TabsContent>

          <TabsContent value="activity" className="pt-4">
            <ActivityList repoId={data.repoId} />
          </TabsContent>

          <TabsContent value="runs" className="pt-4">
            {runs.data && runs.data.length > 0 ? (
              <div className="border">
                <RunsTable runs={runs.data} showRepo={false} />
              </div>
            ) : (
              <EmptyState icon={<RiPulseLine />} title="No changes yet" />
            )}
          </TabsContent>
        </Tabs>

        <div className="flex flex-col gap-4">
          <RequestChangeCard module={data} />
          <FunctionUpdateCard module={data} />
        </div>
      </div>
    </>
  );
}

function PathList({
  title,
  items,
  empty,
}: {
  title: string;
  items: string[];
  empty?: string;
}) {
  return (
    <div className="border">
      <div className="border-b px-3 py-2 text-xs font-medium">{title}</div>
      <ul className="text-muted-foreground text-2xs flex flex-col p-3 font-mono">
        {items.length ? (
          items.map((item) => <li key={item}>{item}</li>)
        ) : (
          <li>{empty ?? "None"}</li>
        )}
      </ul>
    </div>
  );
}
