import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { OptionSelect } from "@/components/common/option-select";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useCreateProject, type NewProjectInput } from "../api";

const TYPES = [
  { value: "frontend", label: "Frontend (Vite + React + TypeScript)" },
  { value: "backend", label: "Backend (NestJS + TypeScript)" },
  { value: "empty", label: "Empty repository (index as is)" },
];

const WHERE = [
  { value: "github", label: "GitHub" },
  { value: "local", label: "Folder on this machine" },
];

const VISIBILITY = [
  { value: "private", label: "Private" },
  { value: "public", label: "Public" },
];

/** Starts a new project from a fixed template. Nothing lands on main until a person approves. */
export function NewProjectDialog({ trigger }: { trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState("frontend");
  const [where, setWhere] = useState("github");
  const [visibility, setVisibility] = useState("private");
  const create = useCreateProject();
  const navigate = useNavigate();

  const local = where === "local";
  const valid = /^([\w.-]+\/)?[\w.-]+$/.test(name.trim());
  // An empty local project has nothing to index, so it needs a template.
  const emptyLocal = local && type === "empty";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const input: NewProjectInput = {
      name: name.trim(),
      description: description.trim() || undefined,
      type: type === "empty" ? undefined : (type as "frontend" | "backend"),
      local: local || undefined,
      visibility: local ? undefined : (visibility as "private" | "public"),
    };
    create.mutate(input, {
      onSuccess: ({ repo, run }) => {
        setOpen(false);
        toast.success(`Created ${repo.fullName}`);
        navigate(input.type ? `/runs/${run.id}` : `/repos/${repo.id}`);
      },
      onError: (error) => toast.error(error.message),
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>
            Starts from a fixed template with install, build and test commands.
            You approve the plan and the change before anything is merged.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="project-name">Name</Label>
            <Input
              id="project-name"
              placeholder="my-service"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
            />
            {!local && (
              <p className="text-muted-foreground text-2xs">
                Just a name creates it under your own GitHub account. To use an
                organisation, write your-org/name with a real organisation you
                can create repositories in.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="project-description">Description (optional)</Label>
            <Textarea
              id="project-description"
              className="min-h-16"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="project-type">Type</Label>
            <OptionSelect
              id="project-type"
              value={type}
              options={TYPES}
              onChange={setType}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="project-where">Where</Label>
            <OptionSelect
              id="project-where"
              value={where}
              options={WHERE}
              onChange={setWhere}
            />
          </div>
          {!local && (
            <div className="flex flex-col gap-1">
              <Label htmlFor="project-visibility">Visibility</Label>
              <OptionSelect
                id="project-visibility"
                value={visibility}
                options={VISIBILITY}
                onChange={setVisibility}
              />
            </div>
          )}
          <p className="text-muted-foreground text-xs">
            {local
              ? "Created under ~/.gantry/projects. The change ends on a gantry/* branch there; no PR."
              : "Creates the repository on your GitHub account or organisation."}
          </p>
          <Button
            type="submit"
            disabled={!valid || emptyLocal || create.isPending}
          >
            {create.isPending && <Spinner />}
            Create project
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
