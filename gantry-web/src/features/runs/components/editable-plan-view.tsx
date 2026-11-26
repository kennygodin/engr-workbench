import { useState } from "react";
import { RiAddLine, RiDeleteBinLine, RiPencilLine } from "@remixicon/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useActor } from "@/features/identity/actor";
import type { Plan, Run } from "@/lib/types";
import { useEditPlan } from "../api";
import { PlanView } from "./plan-view";

type StepDraft = { title: string; detail: string; files: string };

function fromLines(value: string) {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Read-only plan until approval, with a structured in-place edit (P17). */
export function EditablePlanView({ run }: { run: Run }) {
  const [editing, setEditing] = useState(false);
  const plan = run.plan;
  if (!plan) return null;

  const canEdit = run.status === "awaiting_plan_approval";
  if (!canEdit || !editing) {
    return (
      <div className="flex max-w-4xl flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          {run.planEditedBy ? (
            <p className="text-muted-foreground text-xs">
              Edited by {run.planEditedBy}
              {run.planEditedAt
                ? ` at ${new Date(run.planEditedAt).toLocaleString()}`
                : ""}
              .
            </p>
          ) : (
            <span />
          )}
          {canEdit && (
            <Button variant="outline" onClick={() => setEditing(true)}>
              <RiPencilLine data-icon="inline-start" />
              Edit plan
            </Button>
          )}
        </div>
        <PlanView plan={plan} feedback={run.planFeedback} />
      </div>
    );
  }

  return <PlanForm run={run} plan={plan} onCancel={() => setEditing(false)} />;
}

function PlanForm({
  run,
  plan,
  onCancel,
}: {
  run: Run;
  plan: Plan;
  onCancel: () => void;
}) {
  const { actor } = useActor();
  const edit = useEditPlan(run.id);
  const [summary, setSummary] = useState(plan.summary);
  const [steps, setSteps] = useState<StepDraft[]>(
    plan.steps.map((step) => ({ ...step, files: step.files.join(", ") })),
  );
  const [filesToTouch, setFilesToTouch] = useState(
    plan.filesToTouch.join("\n"),
  );
  const [criteria, setCriteria] = useState(plan.acceptanceCriteria.join("\n"));
  const [risks, setRisks] = useState(plan.risks.join("\n"));

  const updateStep = (index: number, patch: Partial<StepDraft>) =>
    setSteps((current) =>
      current.map((step, i) => (i === index ? { ...step, ...patch } : step)),
    );

  const save = () => {
    const next: Plan = {
      summary: summary.trim(),
      steps: steps
        .map((step) => ({
          title: step.title.trim(),
          detail: step.detail.trim(),
          files: step.files
            .split(",")
            .map((file) => file.trim())
            .filter(Boolean),
        }))
        .filter((step) => step.title && step.detail),
      filesToTouch: fromLines(filesToTouch),
      acceptanceCriteria: fromLines(criteria),
      risks: fromLines(risks),
    };
    if (!next.summary || !next.steps.length) {
      toast.error("A plan needs a summary and at least one step");
      return;
    }
    edit.mutate(
      { plan: next, actor },
      {
        onSuccess: () => {
          onCancel();
          toast.success("Plan saved — approve it when ready");
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <div className="bg-muted/30 flex flex-col gap-2 border p-3 text-xs">
        <span>
          Editing the plan in place. The maker uses this exact version after you
          approve it.
        </span>
        <span className="text-muted-foreground">
          Changed your mind? Send it back to the planner instead.
        </span>
      </div>

      <section className="flex flex-col gap-2">
        <label className="text-muted-foreground text-xs font-medium uppercase">
          Summary
        </label>
        <Textarea
          aria-label="Plan summary"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          className="min-h-20"
        />
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-muted-foreground text-xs font-medium uppercase">
          Steps
        </h3>
        {steps.map((step, index) => (
          <div key={index} className="flex flex-col gap-2 border p-3">
            <div className="flex items-center gap-2">
              <span className="bg-muted flex size-5 shrink-0 items-center justify-center text-[11px] font-semibold tabular-nums">
                {index + 1}
              </span>
              <Input
                aria-label={`Step ${index + 1} title`}
                className="h-7"
                value={step.title}
                placeholder="Title"
                onChange={(event) =>
                  updateStep(index, { title: event.target.value })
                }
              />
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={`Remove step ${index + 1}`}
                onClick={() =>
                  setSteps((current) => current.filter((_, i) => i !== index))
                }
              >
                <RiDeleteBinLine />
              </Button>
            </div>
            <Textarea
              aria-label={`Step ${index + 1} detail`}
              value={step.detail}
              placeholder="What happens in this step"
              className="min-h-16"
              onChange={(event) =>
                updateStep(index, { detail: event.target.value })
              }
            />
            <Input
              aria-label={`Step ${index + 1} files`}
              className="h-7 font-mono text-[11px]"
              value={step.files}
              placeholder="Files, comma separated"
              onChange={(event) =>
                updateStep(index, { files: event.target.value })
              }
            />
          </div>
        ))}
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          onClick={() =>
            setSteps((current) => [
              ...current,
              { title: "", detail: "", files: "" },
            ])
          }
        >
          <RiAddLine data-icon="inline-start" />
          Add step
        </Button>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <ListField
          label="Files to touch"
          value={filesToTouch}
          onChange={setFilesToTouch}
        />
        <ListField
          label="Acceptance criteria"
          value={criteria}
          onChange={setCriteria}
        />
        <ListField label="Risks" value={risks} onChange={setRisks} />
      </section>

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={edit.isPending} onClick={save}>
          {edit.isPending ? <span className="text-xs">Saving…</span> : null}
          Save plan
        </Button>
      </div>
    </div>
  );
}

function ListField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label className="text-muted-foreground text-xs font-medium uppercase">
        {label}
      </label>
      <Textarea
        aria-label={label}
        className="min-h-28"
        value={value}
        placeholder="One per line"
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
