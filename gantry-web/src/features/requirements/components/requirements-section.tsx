import { type SelectOption } from "@/components/common/option-select";
import { useState, type FormEvent } from "react";
import { OptionSelect, plainOptions } from "@/components/common/option-select";
import {
  RiAddLine,
  RiDeleteBinLine,
  RiRobotLine,
  RiSparklingLine,
} from "@remixicon/react";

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

import type { Repo, Requirement } from "@/lib/types";
import {
  useCreateRequirement,
  useDeleteRequirement,
  useGenerateRequirements,
  useUpdateRequirement,
  type RequirementInput,
} from "../api";
import { useGenerationRedirect } from "./use-generation-redirect";

type RequirementDraft = RequirementInput;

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

export function RequirementsSection({
  repo,
  requirements,
  moduleOptions,
  stories,
}: {
  repo: Repo;
  requirements: Requirement[];
  moduleOptions: SelectOption[];
  stories: string[];
}) {
  const { actor } = useActor();
  const generate = useGenerationRedirect();
  const createRequirement = useCreateRequirement(repo.id);
  const updateRequirement = useUpdateRequirement(repo.id);
  const deleteRequirement = useDeleteRequirement(repo.id);
  const generateRequirements = useGenerateRequirements(repo.id);
  const [requirementDraft, setRequirementDraft] =
    useState<RequirementDraft>(emptyRequirement);
  const [editingRequirement, setEditingRequirement] = useState<string | null>(
    null,
  );
  const [showRequirementForm, setShowRequirementForm] = useState(false);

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

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Requirements ({requirements.length})</CardTitle>
          <CardDescription>
            Detailed, checkable requirements linked to indexed modules and user
            stories. Generation reads the code; it never edits files.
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
                    <TableCell className="text-2xs font-mono">
                      {item.key}
                    </TableCell>
                    <TableCell className="max-w-[360px]">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium">{item.title}</span>
                        <span className="text-muted-foreground text-2xs line-clamp-2">
                          {item.body}
                        </span>
                        {item.acceptanceCriteria.length > 0 ? (
                          <span className="text-muted-foreground text-2xs">
                            {item.acceptanceCriteria.length} criteria
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-2xs max-w-[240px]">
                      <span>{item.module?.name ?? "Whole repo"}</span>
                      {item.story ? (
                        <span className="text-muted-foreground block truncate">
                          {stories.includes(item.story) ? "Linked: " : "New: "}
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
                        <span className="text-2xs flex items-center gap-1">
                          <RiRobotLine />
                          generated
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-2xs">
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
              <OptionSelect
                id="requirement-module"
                value={requirementDraft.moduleId ?? ""}
                options={moduleOptions}
                onChange={(moduleId) =>
                  setRequirementDraft({
                    ...requirementDraft,
                    moduleId,
                    story: "",
                  })
                }
              />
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
              <OptionSelect
                id="requirement-status"
                value={requirementDraft.status ?? "draft"}
                options={plainOptions(["draft", "approved", "implemented"])}
                onChange={(status) =>
                  setRequirementDraft({ ...requirementDraft, status })
                }
              />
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
              <Button type="button" variant="ghost" onClick={resetRequirement}>
                Cancel
              </Button>
            </div>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
