import { useState, type FormEvent } from "react";
import {
  RiAddLine,
  RiDeleteBinLine,
  RiRobotLine,
  RiSparklingLine,
} from "@remixicon/react";
import { useNavigate } from "react-router";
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
import { Textarea } from "@/components/ui/textarea";
import { useActor } from "@/features/identity/actor";
import { useModules } from "@/features/modules/api";
import { timeAgo } from "@/lib/format";
import type { Repo, Requirement, Run } from "@/lib/types";
import {
  useCreateDocument,
  useCreateRequirement,
  useDeleteDocument,
  useDeleteRequirement,
  useGenerateDocuments,
  useGenerateRequirements,
  useRequirementsOverview,
  useUpdateDocument,
  useUpdateRequirement,
  type DocumentInput,
  type RequirementInput,
} from "../api";

type RequirementDraft = RequirementInput;
type DocumentDraft = DocumentInput;

const emptyRequirement: RequirementDraft = {
  title: "",
  body: "",
  key: "",
  moduleId: "",
  story: "",
  acceptanceCriteria: [],
  status: "draft",
  actor: "user",
};

const emptyDocument: DocumentDraft = {
  title: "",
  content: "",
  kind: "requirements",
  moduleId: "",
  actor: "user",
};

const selectClass = "border-border bg-background h-8 border px-2 text-xs";

export function RequirementsPanel({ repo }: { repo: Repo }) {
  const { actor } = useActor();
  const navigate = useNavigate();
  const overview = useRequirementsOverview(repo.id);
  const modules = useModules(repo.id);
  const createRequirement = useCreateRequirement(repo.id);
  const updateRequirement = useUpdateRequirement(repo.id);
  const deleteRequirement = useDeleteRequirement(repo.id);
  const createDocument = useCreateDocument(repo.id);
  const updateDocument = useUpdateDocument(repo.id);
  const deleteDocument = useDeleteDocument(repo.id);
  const generateRequirements = useGenerateRequirements(repo.id);
  const generateDocuments = useGenerateDocuments(repo.id);

  const [requirementDraft, setRequirementDraft] =
    useState<RequirementDraft>(emptyRequirement);
  const [editingRequirement, setEditingRequirement] = useState<string | null>(
    null,
  );
  const [showRequirementForm, setShowRequirementForm] = useState(false);
  const [documentDraft, setDocumentDraft] =
    useState<DocumentDraft>(emptyDocument);
  const [editingDocument, setEditingDocument] = useState<string | null>(null);
  const [showDocumentForm, setShowDocumentForm] = useState(false);

  if (overview.isPending) return <LoadingBlock rows={5} />;
  if (overview.error) return <ErrorBlock error={overview.error} />;

  const requirements = overview.data.requirements;
  const documents = overview.data.documents;
  const moduleList = modules.data ?? [];
  const stories = moduleList.flatMap((module) => [
    ...(module.userStories ?? []),
    ...(module.features ?? []).flatMap((feature) => feature.userStories ?? []),
  ]);

  const onGenerated = (run: Run, message: string) => {
    toast.success(message);
    navigate(`/runs/${run.id}`);
  };

  const generate = (kind: "requirements" | "documentation", run: Run) =>
    onGenerated(
      run,
      kind === "requirements"
        ? "Generation queued — watch the live log"
        : "Documentation generation queued",
    );

  const submitRequirement = (event: FormEvent) => {
    event.preventDefault();
    const payload: RequirementInput = {
      ...requirementDraft,
      actor,
      moduleId: requirementDraft.moduleId || undefined,
      key: requirementDraft.key?.trim() || undefined,
      story: requirementDraft.story?.trim() || undefined,
    };
    const options = {
      onSuccess: () => {
        toast.success(
          editingRequirement ? "Requirement saved" : "Requirement added",
        );
        resetRequirement();
      },
      onError: (error: Error) => toast.error(error.message),
    };
    if (editingRequirement) {
      updateRequirement.mutate({ ...payload, id: editingRequirement }, options);
    } else {
      createRequirement.mutate(payload, options);
    }
  };

  const resetRequirement = () => {
    setRequirementDraft({ ...emptyRequirement, actor });
    setEditingRequirement(null);
    setShowRequirementForm(false);
  };

  const editRequirement = (item: Requirement) => {
    setRequirementDraft({
      title: item.title,
      body: item.body,
      key: item.key,
      moduleId: item.moduleId ?? "",
      story: item.story ?? "",
      acceptanceCriteria: item.acceptanceCriteria,
      status: item.status,
      actor,
    });
    setEditingRequirement(item.id);
    setShowRequirementForm(true);
  };

  const submitDocument = (event: FormEvent) => {
    event.preventDefault();
    const payload: DocumentInput = {
      ...documentDraft,
      actor,
      moduleId: documentDraft.moduleId || undefined,
    };
    const options = {
      onSuccess: () => {
        toast.success(editingDocument ? "Document saved" : "Document added");
        resetDocument();
      },
      onError: (error: Error) => toast.error(error.message),
    };
    if (editingDocument) {
      updateDocument.mutate({ ...payload, id: editingDocument }, options);
    } else {
      createDocument.mutate(payload, options);
    }
  };

  const resetDocument = () => {
    setDocumentDraft({ ...emptyDocument, actor });
    setEditingDocument(null);
    setShowDocumentForm(false);
  };

  const editDocument = (item: (typeof documents)[number]) => {
    setDocumentDraft({
      title: item.title,
      content: item.content,
      kind: item.kind,
      moduleId: item.moduleId ?? "",
      actor,
    });
    setEditingDocument(item.id);
    setShowDocumentForm(true);
  };

  return (
    <div className="flex max-w-6xl flex-col gap-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Requirements ({requirements.length})</CardTitle>
            <CardDescription>
              Detailed, checkable requirements linked to indexed modules and
              user stories. Generation reads the code; it never edits files.
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={generateRequirements.isPending}
              onClick={() =>
                generateRequirements.mutate(
                  { actor },
                  {
                    onSuccess: (run) => generate("requirements", run),
                    onError: (error) => toast.error(error.message),
                  },
                )
              }
            >
              {generateRequirements.isPending ? (
                <Spinner />
              ) : (
                <RiSparklingLine data-icon="inline-start" />
              )}
              Generate requirements
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setRequirementDraft({ ...emptyRequirement, actor });
                setEditingRequirement(null);
                setShowRequirementForm((open) => !open);
              }}
            >
              <RiAddLine data-icon="inline-start" />
              Add requirement
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {requirements.length > 0 ? (
            <div className="border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Key</TableHead>
                    <TableHead>Requirement</TableHead>
                    <TableHead>Module / story</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requirements.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono text-[11px]">
                        {item.key}
                      </TableCell>
                      <TableCell className="max-w-[360px]">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium">{item.title}</span>
                          <span className="text-muted-foreground line-clamp-2 text-[11px]">
                            {item.body}
                          </span>
                          {item.acceptanceCriteria.length > 0 ? (
                            <span className="text-muted-foreground text-[11px]">
                              {item.acceptanceCriteria.length} criteria
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[240px] text-[11px]">
                        <span>{item.module?.name ?? "Whole repo"}</span>
                        {item.story ? (
                          <span className="text-muted-foreground block truncate">
                            {stories.includes(item.story)
                              ? "Linked: "
                              : "New: "}
                            {item.story}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            item.status === "approved"
                              ? "success"
                              : item.status === "implemented"
                                ? "default"
                                : "outline"
                          }
                        >
                          {item.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {item.source === "generated" ? (
                          <span className="flex items-center gap-1 text-[11px]">
                            <RiRobotLine />
                            generated
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-[11px]">
                            manual
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => editRequirement(item)}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label="Delete requirement"
                            disabled={deleteRequirement.isPending}
                            onClick={() =>
                              deleteRequirement.mutate(
                                { id: item.id, actor },
                                {
                                  onError: (error) =>
                                    toast.error(error.message),
                                },
                              )
                            }
                          >
                            <RiDeleteBinLine />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <EmptyState
              icon={<RiSparklingLine />}
              title="No requirements yet"
              description="Add one by hand or generate a first draft from the code."
            />
          )}

          {showRequirementForm ? (
            <form
              onSubmit={submitRequirement}
              className="border-border grid gap-3 border-t pt-3 md:grid-cols-2"
            >
              <div className="flex flex-col gap-1">
                <Label htmlFor="requirement-title">Title</Label>
                <Input
                  id="requirement-title"
                  value={requirementDraft.title}
                  maxLength={300}
                  placeholder="Retry failed payouts"
                  onChange={(event) =>
                    setRequirementDraft({
                      ...requirementDraft,
                      title: event.target.value,
                    })
                  }
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="requirement-key">Key (optional)</Label>
                <Input
                  id="requirement-key"
                  value={requirementDraft.key ?? ""}
                  maxLength={40}
                  placeholder="Auto-assigned when blank"
                  onChange={(event) =>
                    setRequirementDraft({
                      ...requirementDraft,
                      key: event.target.value,
                    })
                  }
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="requirement-module">Module</Label>
                <select
                  id="requirement-module"
                  className={selectClass}
                  value={requirementDraft.moduleId ?? ""}
                  onChange={(event) =>
                    setRequirementDraft({
                      ...requirementDraft,
                      moduleId: event.target.value,
                      story: "",
                    })
                  }
                >
                  <option value="">Whole repository</option>
                  {moduleList.map((module) => (
                    <option key={module.id} value={module.id}>
                      {module.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="requirement-story">User story</Label>
                <Input
                  id="requirement-story"
                  list="requirement-stories"
                  value={requirementDraft.story ?? ""}
                  placeholder="As a user, I can…"
                  onChange={(event) =>
                    setRequirementDraft({
                      ...requirementDraft,
                      story: event.target.value,
                    })
                  }
                />
                <datalist id="requirement-stories">
                  {stories.map((story, index) => (
                    <option key={`${index}-${story}`} value={story} />
                  ))}
                </datalist>
              </div>
              <div className="flex flex-col gap-1 md:col-span-2">
                <Label htmlFor="requirement-body">Detailed requirement</Label>
                <Textarea
                  id="requirement-body"
                  className="min-h-20"
                  value={requirementDraft.body}
                  placeholder="Behaviour, constraints and edge cases"
                  onChange={(event) =>
                    setRequirementDraft({
                      ...requirementDraft,
                      body: event.target.value,
                    })
                  }
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="requirement-criteria">
                  Acceptance criteria (one per line)
                </Label>
                <Textarea
                  id="requirement-criteria"
                  className="min-h-20"
                  value={(requirementDraft.acceptanceCriteria ?? []).join("\n")}
                  onChange={(event) =>
                    setRequirementDraft({
                      ...requirementDraft,
                      acceptanceCriteria: event.target.value
                        .split("\n")
                        .map((line) => line.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="requirement-status">Status</Label>
                <select
                  id="requirement-status"
                  className={selectClass}
                  value={requirementDraft.status ?? "draft"}
                  onChange={(event) =>
                    setRequirementDraft({
                      ...requirementDraft,
                      status: event.target.value,
                    })
                  }
                >
                  <option value="draft">draft</option>
                  <option value="approved">approved</option>
                  <option value="implemented">implemented</option>
                </select>
              </div>
              <div className="flex items-end gap-2 md:col-span-2">
                <Button
                  type="submit"
                  disabled={
                    !requirementDraft.title.trim() ||
                    createRequirement.isPending ||
                    updateRequirement.isPending
                  }
                >
                  {editingRequirement ? "Save requirement" : "Add requirement"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={resetRequirement}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Documentation ({documents.length})</CardTitle>
            <CardDescription>
              Generated product documents and hand-written specs. Generation is
              read-only — documents are stored in Gantry, not committed to
              GitHub.
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={generateDocuments.isPending}
              onClick={() =>
                generateDocuments.mutate(
                  { actor },
                  {
                    onSuccess: (run) => generate("documentation", run),
                    onError: (error) => toast.error(error.message),
                  },
                )
              }
            >
              {generateDocuments.isPending ? (
                <Spinner />
              ) : (
                <RiSparklingLine data-icon="inline-start" />
              )}
              Generate docs
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setDocumentDraft({ ...emptyDocument, actor });
                setEditingDocument(null);
                setShowDocumentForm((open) => !open);
              }}
            >
              <RiAddLine data-icon="inline-start" />
              Add document
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {documents.length > 0 ? (
            <div className="border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Document</TableHead>
                    <TableHead>Kind</TableHead>
                    <TableHead>Module</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {documents.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="max-w-[420px]">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{item.title}</span>
                            {item.generatedByRunId ? (
                              <Badge variant="secondary">generated</Badge>
                            ) : null}
                          </div>
                          <details className="text-muted-foreground text-[11px]">
                            <summary className="cursor-pointer">
                              View content
                            </summary>
                            <pre className="bg-muted/40 mt-1 max-h-64 overflow-auto p-2 whitespace-pre-wrap">
                              {item.content}
                            </pre>
                          </details>
                        </div>
                      </TableCell>
                      <TableCell className="text-[11px]">{item.kind}</TableCell>
                      <TableCell className="text-[11px]">
                        {item.module?.name ?? "Whole repo"}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-[11px]">
                        {timeAgo(item.createdAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          {item.generatedByRunId ? (
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() =>
                                navigate(`/runs/${item.generatedByRunId}`)
                              }
                            >
                              Run
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => editDocument(item)}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label="Delete document"
                            disabled={deleteDocument.isPending}
                            onClick={() =>
                              deleteDocument.mutate(
                                { id: item.id, actor },
                                {
                                  onError: (error) =>
                                    toast.error(error.message),
                                },
                              )
                            }
                          >
                            <RiDeleteBinLine />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <EmptyState
              icon={<RiSparklingLine />}
              title="No documents yet"
              description="Generate a first draft or add a spec by hand."
            />
          )}

          {showDocumentForm ? (
            <form
              onSubmit={submitDocument}
              className="border-border grid gap-3 border-t pt-3 md:grid-cols-2"
            >
              <div className="flex flex-col gap-1">
                <Label htmlFor="document-title">Title</Label>
                <Input
                  id="document-title"
                  value={documentDraft.title}
                  maxLength={300}
                  placeholder="Payouts requirements"
                  onChange={(event) =>
                    setDocumentDraft({
                      ...documentDraft,
                      title: event.target.value,
                    })
                  }
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="document-kind">Kind</Label>
                <select
                  id="document-kind"
                  className={selectClass}
                  value={documentDraft.kind ?? "requirements"}
                  onChange={(event) =>
                    setDocumentDraft({
                      ...documentDraft,
                      kind: event.target.value,
                    })
                  }
                >
                  <option value="requirements">requirements</option>
                  <option value="architecture">architecture</option>
                  <option value="user_guide">user_guide</option>
                  <option value="api">api</option>
                </select>
              </div>
              <div className="flex flex-col gap-1 md:col-span-2">
                <Label htmlFor="document-module">Module</Label>
                <select
                  id="document-module"
                  className={selectClass}
                  value={documentDraft.moduleId ?? ""}
                  onChange={(event) =>
                    setDocumentDraft({
                      ...documentDraft,
                      moduleId: event.target.value,
                    })
                  }
                >
                  <option value="">Whole repository</option>
                  {moduleList.map((module) => (
                    <option key={module.id} value={module.id}>
                      {module.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1 md:col-span-2">
                <Label htmlFor="document-content">Content (Markdown)</Label>
                <Textarea
                  id="document-content"
                  className="min-h-32 font-mono"
                  value={documentDraft.content}
                  onChange={(event) =>
                    setDocumentDraft({
                      ...documentDraft,
                      content: event.target.value,
                    })
                  }
                />
              </div>
              <div className="flex items-end gap-2 md:col-span-2">
                <Button
                  type="submit"
                  disabled={
                    !documentDraft.title.trim() ||
                    !documentDraft.content.trim() ||
                    createDocument.isPending ||
                    updateDocument.isPending
                  }
                >
                  {editingDocument ? "Save document" : "Add document"}
                </Button>
                <Button type="button" variant="ghost" onClick={resetDocument}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
