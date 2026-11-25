import { useState } from "react";
import {
  RiArrowRightLine,
  RiFlashlightLine,
  RiPulseLine,
} from "@remixicon/react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { HealthBadge } from "@/components/common/status-badge";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { RunsTable } from "@/features/runs/components/runs-table";
import { useCreateChangeRun, useRuns } from "@/features/runs/api";
import type { Module } from "@/lib/types";
import { useModule } from "../api";

export function ModuleDetailPage() {
  const { moduleId = "" } = useParams();
  const module = useModule(moduleId);
  const runs = useRuns({ moduleId });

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
            <TabsTrigger value="files">Files & tests</TabsTrigger>
            <TabsTrigger value="runs">Runs</TabsTrigger>
          </TabsList>

          <TabsContent value="features" className="flex flex-col gap-3 pt-4">
            {data.features.map((feature) => (
              <div key={feature.name} className="border p-4">
                <div className="text-xs font-medium">{feature.name}</div>
                <p className="text-muted-foreground mt-1 text-xs">
                  {feature.description}
                </p>
                {feature.userStories.length > 0 && (
                  <ul className="mt-3 flex flex-col gap-1.5">
                    {feature.userStories.map((story) => (
                      <li
                        key={story}
                        className="border-primary/40 border-l-2 pl-2.5 text-xs"
                      >
                        {story}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </TabsContent>

          <TabsContent value="endpoints" className="pt-4">
            {data.endpoints.length ? (
              <div className="border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-20">Method</TableHead>
                      <TableHead>Path</TableHead>
                      <TableHead>Description</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.endpoints.map((endpoint) => (
                      <TableRow key={`${endpoint.method} ${endpoint.path}`}>
                        <TableCell>
                          <Badge variant="outline" className="font-mono">
                            {endpoint.method}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-[11px]">
                          {endpoint.path}
                        </TableCell>
                        <TableCell className="text-muted-foreground whitespace-normal">
                          {endpoint.description}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <EmptyState
                icon={<RiFlashlightLine />}
                title="No endpoints found"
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
                        <TableCell className="font-mono text-[11px]">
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
                title="No screens found"
                description="Re-index this repository to capture screens."
              />
            )}
          </TabsContent>

          <TabsContent value="files" className="grid gap-4 pt-4 md:grid-cols-2">
            <PathList title="Paths" items={data.paths} />
            <PathList
              title="Tests"
              items={data.testFiles}
              empty="No tests cover this module"
            />
          </TabsContent>

          <TabsContent value="runs" className="pt-4">
            {runs.data && runs.data.length > 0 ? (
              <div className="border">
                <RunsTable runs={runs.data} showRepo={false} />
              </div>
            ) : (
              <EmptyState
                icon={<RiPulseLine />}
                title="No changes requested on this module yet"
              />
            )}
          </TabsContent>
        </Tabs>

        <RequestChangeCard module={data} />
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
      <ul className="text-muted-foreground flex flex-col p-3 font-mono text-[11px]">
        {items.length ? (
          items.map((item) => <li key={item}>{item}</li>)
        ) : (
          <li>{empty ?? "None"}</li>
        )}
      </ul>
    </div>
  );
}

const EXAMPLES = [
  "Send the OTP to the user's email instead of their phone number",
  "Add rate limiting to the endpoints in this module",
  "Add unit tests for the main flows",
];

function RequestChangeCard({ module }: { module: Module }) {
  const [prompt, setPrompt] = useState("");
  const create = useCreateChangeRun();
  const navigate = useNavigate();

  const submit = () =>
    create.mutate(
      { repoId: module.repoId, moduleId: module.id, prompt: prompt.trim() },
      {
        onSuccess: (run) => navigate(`/runs/${run.id}`),
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <Card className="h-fit xl:sticky xl:top-6">
      <CardHeader>
        <CardTitle>Request a change</CardTitle>
        <CardDescription>
          Describe what you want. Gantry plans it, you approve the plan, then a
          maker writes it and a separate checker reviews it before tests run.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Textarea
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder={`What should change in ${module.name}?`}
          className="min-h-32"
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              (event.metaKey || event.ctrlKey) &&
              prompt.trim().length >= 5
            )
              submit();
          }}
        />
        <div className="flex flex-col gap-1">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              className="text-muted-foreground hover:text-foreground text-left text-[11px]"
              onClick={() => setPrompt(example)}
            >
              › {example}
            </button>
          ))}
        </div>
        <Button
          disabled={prompt.trim().length < 5 || create.isPending}
          onClick={submit}
        >
          {create.isPending ? <Spinner /> : null}
          Plan this change
          <RiArrowRightLine data-icon="inline-end" />
        </Button>
        <span className="text-muted-foreground text-[11px]">
          Nothing touches your main branch. Work happens on a gantry/* branch.
        </span>
      </CardContent>
    </Card>
  );
}
