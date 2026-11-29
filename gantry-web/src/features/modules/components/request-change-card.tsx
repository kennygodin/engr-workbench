import { useState, type FormEvent } from "react";

import { RiArrowRightLine } from "@remixicon/react";
import { useNavigate } from "react-router";

import { toast } from "sonner";
import { BranchSelect } from "@/components/branch-select";
import { Label } from "@/components/ui/label";
import { useRepo, useRepoBranches } from "@/features/repos/api";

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

import { Textarea } from "@/components/ui/textarea";

import { useCreateChangeRun, useCreateFunctionRun } from "@/features/runs/api";
import type { Module } from "@/lib/types";

export const EXAMPLES = [
  "Send the OTP to the user's email instead of their phone number",
  "Add rate limiting to the endpoints in this module",
  "Add unit tests for the main flows",
];

export function RequestChangeCard({ module }: { module: Module }) {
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
export function FunctionUpdateCard({ module }: { module: Module }) {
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
