import { useState, type FormEvent } from "react";
import { ConfirmAction } from "@/components/common/confirm-action";
import {
  RiAddLine,
  RiArrowRightLine,
  RiDeleteBinLine,
  RiFlashlightLine,
  RiPulseLine,
  RiRefreshLine,
} from "@remixicon/react";
import { useNavigate, useParams } from "react-router";
import { OptionSelect, plainOptions } from "@/components/common/option-select";
import { toast } from "sonner";
import { BranchSelect } from "@/components/branch-select";
import { Label } from "@/components/ui/label";
import { useRepo, useRepoBranches } from "@/features/repos/api";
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
import { Input } from "@/components/ui/input";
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
import { ActivityList } from "@/features/activity/components/activity-list";
import { RunsTable } from "@/features/runs/components/runs-table";
import {
  useCreateChangeRun,
  useCreateFunctionRun,
  useRuns,
} from "@/features/runs/api";
import type {
  CatalogItem,
  Endpoint,
  Feature,
  ListChange,
  Module,
  TestCase,
} from "@/lib/types";
import {
  useCatalogItems,
  useCatalogItemMutations,
  type CatalogItemKind,
  useCreateTestCase,
  useDeleteTestCase,
  useModule,
  useModuleVersions,
  useRebuildFeature,
  useRebuildModule,
  useRecordTestResult,
  useUpdateEndpoint,
  useUpdateFeature,
  useUpdateTestCase,
  useVersionDiff,
} from "../api";

const ACTOR = "user";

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

/** Editable first-class story and criterion rows (P17). */
function StoriesPanel({ module }: { module: Module }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <CatalogItemList
        module={module}
        kind="story"
        title="User stories"
        description="Manual rows survive a re-index. Edits save on blur and are logged."
      />
      <CatalogItemList
        module={module}
        kind="criterion"
        title="Acceptance criteria"
        description="What this module must do to be complete."
      />
    </div>
  );
}

function CatalogItemList({
  module,
  kind,
  title,
  description,
}: {
  module: Module;
  kind: CatalogItemKind;
  title: string;
  description: string;
}) {
  const [draft, setDraft] = useState("");
  const items = useCatalogItems(module.id, kind);
  const mutations = useCatalogItemMutations(module.repoId, module.id, kind);
  const pending =
    mutations.create.isPending ||
    mutations.update.isPending ||
    mutations.remove.isPending;
  const onError = (error: Error) => toast.error(error.message);

  const add = () => {
    const text = draft.trim();
    if (!text) return;
    mutations.create.mutate(
      { text, actor: ACTOR },
      {
        onSuccess: () => {
          setDraft("");
          toast.success("Added");
        },
        onError,
      },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {items.isPending ? (
          <LoadingBlock rows={2} />
        ) : items.error ? (
          <ErrorBlock error={items.error} />
        ) : (
          <ul className="flex flex-col gap-1.5">
            {items.data?.length ? (
              items.data.map((item) => (
                <CatalogItemRow
                  key={item.id}
                  item={item}
                  title={title}
                  pending={pending}
                  onSave={(text) =>
                    mutations.update.mutate(
                      { id: item.id, text, actor: ACTOR },
                      {
                        onSuccess: () => toast.success("Saved"),
                        onError,
                      },
                    )
                  }
                  onRemove={() =>
                    mutations.remove.mutate(
                      { id: item.id, actor: ACTOR },
                      {
                        onSuccess: () => toast.success("Removed"),
                        onError,
                      },
                    )
                  }
                />
              ))
            ) : (
              <li className="text-muted-foreground text-xs">None yet</li>
            )}
          </ul>
        )}
        <div className="flex gap-2">
          <Input
            className="h-7"
            value={draft}
            placeholder="Add one, then press Enter"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                add();
              }
            }}
          />
          <Button size="sm" disabled={pending || !draft.trim()} onClick={add}>
            Add
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function CatalogItemRow({
  item,
  title,
  pending,
  onSave,
  onRemove,
}: {
  item: CatalogItem;
  title: string;
  pending: boolean;
  onSave: (text: string) => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center gap-1.5">
      <Input
        key={`${item.id}:${item.text}`}
        className="h-7"
        defaultValue={item.text}
        aria-label={`${title} row`}
        onBlur={(event) => {
          const text = event.target.value.trim();
          if (text && text !== item.text) onSave(text);
        }}
      />
      {item.source === "manual" && (
        <Badge variant="outline" className="shrink-0">
          manual
        </Badge>
      )}
      <ConfirmAction
        trigger={
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={`Remove ${item.text}`}
            disabled={pending}
          >
            <RiDeleteBinLine />
          </Button>
        }
        title="Remove this item?"
        description={item.text}
        confirmLabel="Remove"
        destructive
        onConfirm={onRemove}
      />
    </li>
  );
}

/** Diff between two indexed snapshots, with no AI/network involved (P8). */
function VersionsPanel({ module }: { module: Module }) {
  const versions = useModuleVersions(module.id);
  const [from, setFrom] = useState<number>();
  const [to, setTo] = useState<number>();
  const list = versions.data ?? [];
  const versionOptions = list.map((version) => ({
    value: String(version.version),
    label: `v${version.version}`,
  }));
  const fromVersion =
    from ?? (list.length > 1 ? list[list.length - 2].version : undefined);
  const toVersion =
    to ?? (list.length ? list[list.length - 1].version : undefined);
  const diff = useVersionDiff(module.id, fromVersion, toVersion);

  if (versions.isPending) return <LoadingBlock rows={4} />;
  if (versions.error) return <ErrorBlock error={versions.error} />;
  if (list.length < 2)
    return (
      <EmptyState
        icon={<RiPulseLine />}
        title="Only one version recorded"
        description="Rebuild this module to capture another snapshot, then compare them here."
      />
    );
  if (fromVersion === toVersion)
    return (
      <EmptyState
        icon={<RiRefreshLine />}
        title="Pick two different versions"
        description="Choose a different version from the first list to see what changed."
      />
    );

  const change = diff.data;
  const lists: { title: string; change: ListChange }[] = change
    ? [
        { title: "User stories", change: change.lists.userStories },
        {
          title: "Acceptance criteria",
          change: change.lists.acceptanceCriteria,
        },
        { title: "Features", change: change.lists.features },
        { title: "Endpoints", change: change.lists.endpoints },
        { title: "Paths", change: change.lists.paths },
        { title: "Test files", change: change.lists.testFiles },
      ]
    : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground text-2xs">Version</span>
        <OptionSelect
          size="sm"
          value={String(fromVersion)}
          options={versionOptions}
          onChange={(value) => setFrom(Number(value))}
        />
        <span className="text-muted-foreground text-2xs">to</span>
        <OptionSelect
          size="sm"
          value={String(toVersion)}
          options={versionOptions}
          onChange={(value) => setTo(Number(value))}
        />
        {change && (
          <Badge variant={change.changeCount ? "warning" : "default"}>
            {change.changeCount} changes
          </Badge>
        )}
        <span className="text-muted-foreground text-2xs ml-auto">
          Snapshots are captured on index and rebuild; inline edits stay on the
          current module.
        </span>
      </div>

      {diff.isPending && <LoadingBlock rows={3} />}
      {diff.error && <ErrorBlock error={diff.error} />}

      {change && (
        <div className="grid gap-3 md:grid-cols-2">
          {Object.entries(change.fields).map(([field, value]) => (
            <div key={field} className="border p-3 text-xs">
              <div className="mb-1 font-medium capitalize">{field}</div>
              <div className="text-muted-foreground">
                {value.before || "—"} <span className="mx-1">→</span>{" "}
                {value.after || "—"}
              </div>
            </div>
          ))}
          {lists.map((item) => (
            <ChangeList
              key={item.title}
              title={item.title}
              change={item.change}
            />
          ))}
          {change.changeCount === 0 && (
            <EmptyState
              icon={<RiRefreshLine />}
              title="No changes between these versions"
              description="The indexer captured the same catalog in both snapshots."
            />
          )}
        </div>
      )}
    </div>
  );
}

function ChangeList({ title, change }: { title: string; change: ListChange }) {
  if (!change.added.length && !change.removed.length) return null;
  return (
    <div className="border p-3">
      <div className="mb-2 text-xs font-medium">{title}</div>
      {change.added.map((item) => (
        <div key={`a-${item}`} className="text-2xs text-emerald-600">
          + {item}
        </div>
      ))}
      {change.removed.map((item) => (
        <div key={`r-${item}`} className="text-2xs text-red-600">
          − {item}
        </div>
      ))}
    </div>
  );
}

function EditableFeature({
  feature,
  moduleId,
  repoId,
}: {
  feature: Feature;
  moduleId: string;
  repoId: string;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(feature.name);
  const [description, setDescription] = useState(feature.description);
  const [stories, setStories] = useState(feature.userStories.join("\n"));
  const update = useUpdateFeature(moduleId);
  const rebuild = useRebuildFeature(repoId);
  const navigate = useNavigate();

  const save = () =>
    update.mutate(
      {
        id: feature.id,
        actor: ACTOR,
        name: name.trim(),
        description: description.trim(),
        userStories: stories
          .split("\n")
          .map((story) => story.trim())
          .filter(Boolean),
      },
      {
        onSuccess: () => {
          setEditing(false);
          toast.success("Feature saved");
        },
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <div className="border p-4">
      {editing ? (
        <div className="flex flex-col gap-2">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="min-h-16"
          />
          <Textarea
            value={stories}
            onChange={(event) => setStories(event.target.value)}
            placeholder="One user story per line"
            className="min-h-16"
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={update.isPending || !name.trim()}
              onClick={save}
            >
              {update.isPending ? <Spinner /> : null}
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="text-xs font-medium">{feature.name}</div>
            <div className="flex gap-1">
              <Button
                size="xs"
                variant="outline"
                disabled={rebuild.isPending}
                onClick={() =>
                  rebuild.mutate(
                    { id: feature.id, actor: ACTOR },
                    {
                      onSuccess: (run) => navigate(`/runs/${run.id}`),
                      onError: (error) => toast.error(error.message),
                    },
                  )
                }
              >
                Rebuild
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => setEditing(true)}
              >
                Edit
              </Button>
            </div>
          </div>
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
        </>
      )}
    </div>
  );
}

function EditableEndpointRow({
  endpoint,
  moduleId,
}: {
  endpoint: Endpoint;
  moduleId: string;
}) {
  const [editing, setEditing] = useState(false);
  const [method, setMethod] = useState(endpoint.method);
  const [path, setPath] = useState(endpoint.path);
  const [description, setDescription] = useState(endpoint.description);
  const update = useUpdateEndpoint(moduleId);

  if (editing) {
    return (
      <TableRow>
        <TableCell>
          <Input
            value={method}
            onChange={(event) => setMethod(event.target.value)}
          />
        </TableCell>
        <TableCell>
          <Input
            value={path}
            onChange={(event) => setPath(event.target.value)}
          />
        </TableCell>
        <TableCell>
          <Input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </TableCell>
        <TableCell>
          <div className="flex gap-1">
            <Button
              size="icon-xs"
              disabled={update.isPending || !method.trim() || !path.trim()}
              onClick={() =>
                update.mutate(
                  {
                    id: endpoint.id,
                    actor: ACTOR,
                    method: method.trim(),
                    path: path.trim(),
                    description: description.trim(),
                  },
                  {
                    onSuccess: () => {
                      setEditing(false);
                      toast.success("Endpoint saved");
                    },
                    onError: (error) => toast.error(error.message),
                  },
                )
              }
            >
              Save
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              onClick={() => setEditing(false)}
            >
              ✕
            </Button>
          </div>
        </TableCell>
      </TableRow>
    );
  }

  return (
    <TableRow>
      <TableCell>
        <Badge variant="outline" className="font-mono">
          {endpoint.method}
        </Badge>
      </TableCell>
      <TableCell className="text-2xs font-mono">{endpoint.path}</TableCell>
      <TableCell className="text-muted-foreground whitespace-normal">
        {endpoint.description}
      </TableCell>
      <TableCell>
        <Button size="xs" variant="outline" onClick={() => setEditing(true)}>
          Edit
        </Button>
      </TableCell>
    </TableRow>
  );
}

function TestsPanel({ module }: { module: Module }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [recording, setRecording] = useState<string | null>(null);
  const [status, setStatus] = useState("pass");
  const [output, setOutput] = useState("");
  const create = useCreateTestCase(module.repoId, module.id);
  const remove = useDeleteTestCase(module.repoId, module.id);
  const rename = useUpdateTestCase(module.id);
  const record = useRecordTestResult(module.repoId, module.id);
  const cases = module.testCases ?? [];

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Add a test case</CardTitle>
          <CardDescription>
            Keep the catalog's acceptance tests alongside the feature they
            cover.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Test case name"
          />
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What should this test verify?"
            className="min-h-16"
          />
          <Button
            size="sm"
            className="self-start"
            disabled={create.isPending || !name.trim()}
            onClick={() =>
              create.mutate(
                {
                  name: name.trim(),
                  description: description.trim(),
                  actor: ACTOR,
                },
                {
                  onSuccess: () => {
                    setName("");
                    setDescription("");
                    toast.success("Test case added");
                  },
                  onError: (error) => toast.error(error.message),
                },
              )
            }
          >
            <RiAddLine data-icon="inline-start" />
            Add test case
          </Button>
        </CardContent>
      </Card>

      {cases.length === 0 ? (
        <EmptyState
          icon={<RiFlashlightLine />}
          title="No test cases yet"
          description="Add one above, or re-index to discover test files."
        />
      ) : (
        <div className="border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Test case</TableHead>
                <TableHead className="w-28">Latest result</TableHead>
                <TableHead className="w-64">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cases.map((testCase) => (
                <TestCaseRow
                  key={testCase.id}
                  testCase={testCase}
                  recording={recording === testCase.id}
                  status={status}
                  output={output}
                  onStatus={setStatus}
                  onOutput={setOutput}
                  onRecord={() => {
                    record.mutate(
                      {
                        id: testCase.id,
                        status,
                        output: output.trim() || undefined,
                        actor: ACTOR,
                      },
                      {
                        onSuccess: () => {
                          setRecording(null);
                          setOutput("");
                          toast.success("Result recorded");
                        },
                        onError: (error) => toast.error(error.message),
                      },
                    );
                  }}
                  onToggleRecord={() =>
                    setRecording(recording === testCase.id ? null : testCase.id)
                  }
                  onDelete={() =>
                    remove.mutate(testCase.id, {
                      onSuccess: () => toast.success("Test case removed"),
                      onError: (error) => toast.error(error.message),
                    })
                  }
                  onRename={(next) =>
                    rename.mutate(
                      {
                        id: testCase.id,
                        actor: ACTOR,
                        name: next,
                        description: testCase.description,
                      },
                      {
                        onSuccess: () => toast.success("Test case saved"),
                        onError: (error) => toast.error(error.message),
                      },
                    )
                  }
                />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function TestCaseRow({
  testCase,
  recording,
  status,
  output,
  onStatus,
  onOutput,
  onRecord,
  onToggleRecord,
  onDelete,
  onRename,
}: {
  testCase: TestCase;
  recording: boolean;
  status: string;
  output: string;
  onStatus: (value: string) => void;
  onOutput: (value: string) => void;
  onRecord: () => void;
  onToggleRecord: () => void;
  onDelete: () => void;
  onRename: (name: string) => void;
}) {
  const [name, setName] = useState(testCase.name);
  const latest = testCase.results[0];

  return (
    <TableRow>
      <TableCell>
        <div className="flex items-center gap-2">
          <Input
            className="h-7 max-w-56"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => {
              if (name.trim() && name !== testCase.name) onRename(name.trim());
            }}
          />
          <span className="text-muted-foreground text-2xs">
            {testCase.description}
          </span>
        </div>
      </TableCell>
      <TableCell>
        {latest ? (
          <Badge
            variant={latest.status === "pass" ? "default" : "destructive"}
            className="text-3xs"
          >
            {latest.status}
          </Badge>
        ) : (
          <span className="text-muted-foreground text-2xs">not run</span>
        )}
      </TableCell>
      <TableCell>
        {recording ? (
          <div className="flex flex-col gap-1">
            <div className="flex gap-1">
              <OptionSelect
                size="sm"
                value={status}
                options={plainOptions(["pass", "fail", "skipped"])}
                onChange={onStatus}
              />
              <Button size="icon-xs" onClick={onRecord}>
                Save
              </Button>
              <Button size="icon-xs" variant="ghost" onClick={onToggleRecord}>
                ✕
              </Button>
            </div>
            <Input
              className="h-7"
              value={output}
              onChange={(event) => onOutput(event.target.value)}
              placeholder="Output (optional)"
            />
          </div>
        ) : (
          <div className="flex gap-1">
            <Button size="xs" variant="outline" onClick={onToggleRecord}>
              Record result
            </Button>
            <ConfirmAction
              trigger={
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Delete test case"
                >
                  <RiDeleteBinLine />
                </Button>
              }
              title="Delete this test case?"
              description="Its recorded results are removed too."
              confirmLabel="Delete"
              destructive
              onConfirm={onDelete}
            />
          </div>
        )}
      </TableCell>
    </TableRow>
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

const EXAMPLES = [
  "Send the OTP to the user's email instead of their phone number",
  "Add rate limiting to the endpoints in this module",
  "Add unit tests for the main flows",
];

function RequestChangeCard({ module }: { module: Module }) {
  const [prompt, setPrompt] = useState("");
  const repo = useRepo(module.repoId);
  const repoBranches = useRepoBranches(module.repoId);
  const [baseBranch, setBaseBranch] = useState<string | null>(null);
  const workingBranch = repo.data?.workingBranch;
  const base = baseBranch ?? workingBranch ?? "";
  const create = useCreateChangeRun();
  const navigate = useNavigate();

  const submit = () =>
    create.mutate(
      {
        repoId: module.repoId,
        moduleId: module.id,
        prompt: prompt.trim(),
        baseBranch: baseBranch ?? undefined,
      },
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
            <Button
              key={example}
              type="button"
              variant="ghost"
              size="xs"
              className="text-muted-foreground justify-start"
              onClick={() => setPrompt(example)}
            >
              › {example}
            </Button>
          ))}
        </div>
        {workingBranch && (
          <div className="flex flex-col gap-1">
            <Label htmlFor="base-branch">Base branch (PR target)</Label>
            <BranchSelect
              id="base-branch"
              value={base}
              branches={repoBranches.data?.branches}
              loading={repoBranches.isPending}
              onChange={setBaseBranch}
            />
            {base !== workingBranch && (
              <span className="text-2xs text-amber-600">
                The module catalog was indexed on {workingBranch}. Planning on{" "}
                {base} reuses it, so it may not match that branch exactly.
              </span>
            )}
          </div>
        )}
        <Button
          disabled={prompt.trim().length < 5 || create.isPending}
          onClick={submit}
        >
          {create.isPending ? <Spinner /> : null}
          Plan this change
          <RiArrowRightLine data-icon="inline-end" />
        </Button>
        <span className="text-muted-foreground text-2xs">
          Nothing touches your main branch. Work happens on a gantry/* branch.
        </span>
      </CardContent>
    </Card>
  );
}

/** Structured "update a function" form; still goes through the normal gates (P17). */
function FunctionUpdateCard({ module }: { module: Module }) {
  const [symbol, setSymbol] = useState("");
  const [file, setFile] = useState("");
  const [currentBehavior, setCurrentBehavior] = useState("");
  const [desiredBehavior, setDesiredBehavior] = useState("");
  const [criteria, setCriteria] = useState("");
  const create = useCreateFunctionRun();
  const navigate = useNavigate();

  const ready =
    symbol.trim().length > 0 &&
    desiredBehavior.trim().length >= 5 &&
    !create.isPending;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    create.mutate(
      {
        moduleId: module.id,
        symbol: symbol.trim(),
        file: file.trim() || undefined,
        currentBehavior: currentBehavior.trim() || undefined,
        desiredBehavior: desiredBehavior.trim(),
        criteria: criteria
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      },
      {
        onSuccess: (run) => {
          toast.success("Change run created — review its plan");
          navigate(`/runs/${run.id}`);
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Update a function</CardTitle>
        <CardDescription>
          Describe one function and its desired behaviour. Gantry plans a scoped
          change with the same approval gates.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={submit}>
          <Input
            aria-label="Function name"
            value={symbol}
            placeholder="Function name, e.g. calculateFee(amount)"
            onChange={(event) => setSymbol(event.target.value)}
          />
          <Input
            aria-label="File (optional)"
            value={file}
            placeholder="File (optional)"
            onChange={(event) => setFile(event.target.value)}
          />
          <Textarea
            aria-label="Current behaviour"
            value={currentBehavior}
            placeholder="Current behaviour (optional)"
            className="min-h-16"
            onChange={(event) => setCurrentBehavior(event.target.value)}
          />
          <Textarea
            aria-label="Desired behaviour"
            value={desiredBehavior}
            placeholder="Desired behaviour"
            className="min-h-20"
            onChange={(event) => setDesiredBehavior(event.target.value)}
          />
          <Textarea
            aria-label="Acceptance criteria"
            value={criteria}
            placeholder="Acceptance criteria, one per line"
            className="min-h-16"
            onChange={(event) => setCriteria(event.target.value)}
          />
          <Button type="submit" disabled={!ready}>
            {create.isPending ? <Spinner /> : null}
            Plan function update
            <RiArrowRightLine data-icon="inline-end" />
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
