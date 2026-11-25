import { RiCheckboxCircleLine, RiErrorWarningLine } from "@remixicon/react";
import type { Plan } from "@/lib/types";

export function PlanView({
  plan,
  feedback,
}: {
  plan: Plan;
  feedback: string | null;
}) {
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <section>
        <h3 className="text-muted-foreground text-xs font-medium uppercase">
          Summary
        </h3>
        <p className="mt-2 text-sm leading-relaxed">{plan.summary}</p>
        {feedback && (
          <p className="border-status-warning-foreground text-muted-foreground mt-2 border-l-2 pl-3 text-xs">
            Revised after your feedback: “{feedback}”
          </p>
        )}
      </section>

      <section>
        <h3 className="text-muted-foreground text-xs font-medium uppercase">
          Steps
        </h3>
        <ol className="mt-2 flex flex-col gap-2">
          {plan.steps.map((step, index) => (
            <li key={step.title} className="flex gap-3 border p-3">
              <span className="bg-muted flex size-5 shrink-0 items-center justify-center text-[11px] font-semibold tabular-nums">
                {index + 1}
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-xs font-medium">{step.title}</span>
                <span className="text-muted-foreground text-xs">
                  {step.detail}
                </span>
                {step.files.length > 0 && (
                  <span className="text-muted-foreground font-mono text-[11px]">
                    {step.files.join(", ")}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="text-muted-foreground text-xs font-medium uppercase">
            Acceptance criteria
          </h3>
          <ul className="mt-2 flex flex-col gap-1.5">
            {plan.acceptanceCriteria.map((item) => (
              <li key={item} className="flex gap-2 text-xs">
                <RiCheckboxCircleLine className="text-status-success-foreground mt-0.5 size-3.5 shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="text-muted-foreground text-xs font-medium uppercase">
            Risks
          </h3>
          <ul className="mt-2 flex flex-col gap-1.5">
            {plan.risks.length ? (
              plan.risks.map((item) => (
                <li key={item} className="flex gap-2 text-xs">
                  <RiErrorWarningLine className="text-status-warning-foreground mt-0.5 size-3.5 shrink-0" />
                  {item}
                </li>
              ))
            ) : (
              <li className="text-muted-foreground text-xs">None identified</li>
            )}
          </ul>
        </div>
      </section>
    </div>
  );
}
