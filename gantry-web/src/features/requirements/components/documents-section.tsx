import { useNavigate } from "react-router";
import { type SelectOption } from "@/components/common/option-select";
import { useState, type FormEvent } from "react";
import { OptionSelect, plainOptions } from "@/components/common/option-select";
import { RiAddLine, RiDeleteBinLine, RiSparklingLine } from "@remixicon/react";

import { toast } from "sonner";
import { EmptyState } from "@/components/common/empty-state";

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

import { timeAgo } from "@/lib/format";
import type { Document, Repo } from "@/lib/types";
import {
  useCreateDocument,
  useDeleteDocument,
  useGenerateDocuments,
  useUpdateDocument,
  type DocumentInput,
} from "../api";
import { useGenerationRedirect } from "./use-generation-redirect";

type DocumentDraft = DocumentInput;

const emptyDocument: DocumentDraft = {
  title: "",
  content: "",
  kind: "requirements",
  moduleId: "",
  actor: "user",
};

export function DocumentsSection({
  repo,
  documents,
  moduleOptions,
}: {
  repo: Repo;
  documents: Document[];
  moduleOptions: SelectOption[];
}) {
  const { actor } = useActor();
  const navigate = useNavigate();
  const generate = useGenerationRedirect();
  const createDocument = useCreateDocument(repo.id);
  const updateDocument = useUpdateDocument(repo.id);
  const deleteDocument = useDeleteDocument(repo.id);
  const generateDocuments = useGenerateDocuments(repo.id);
  const [documentDraft, setDocumentDraft] =
    useState<DocumentDraft>(emptyDocument);
  const [editingDocument, setEditingDocument] = useState<string | null>(null);
  const [showDocumentForm, setShowDocumentForm] = useState(false);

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
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Documentation ({documents.length})</CardTitle>
          <CardDescription>
            Generated product documents and hand-written specs. Generation is
            read-only — documents are stored in Gantry, not committed to GitHub.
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
                        <details className="text-muted-foreground text-2xs">
                          <summary className="cursor-pointer">
                            View content
                          </summary>
                          <pre className="bg-muted/40 mt-1 max-h-64 overflow-auto p-2 whitespace-pre-wrap">
                            {item.content}
                          </pre>
                        </details>
                      </div>
                    </TableCell>
                    <TableCell className="text-2xs">{item.kind}</TableCell>
                    <TableCell className="text-2xs">
                      {item.module?.name ?? "Whole repo"}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-2xs">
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
                                onError: (error) => toast.error(error.message),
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
              <OptionSelect
                id="document-kind"
                value={documentDraft.kind ?? "requirements"}
                options={plainOptions([
                  "requirements",
                  "architecture",
                  "user_guide",
                  "api",
                ])}
                onChange={(kind) =>
                  setDocumentDraft({ ...documentDraft, kind })
                }
              />
            </div>
            <div className="flex flex-col gap-1 md:col-span-2">
              <Label htmlFor="document-module">Module</Label>
              <OptionSelect
                id="document-module"
                value={documentDraft.moduleId ?? ""}
                options={moduleOptions}
                onChange={(moduleId) =>
                  setDocumentDraft({ ...documentDraft, moduleId })
                }
              />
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
  );
}
