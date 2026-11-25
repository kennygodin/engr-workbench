import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "warning" | "info";
}) {
  return (
    <div
      className={cn(
        "bg-card ring-foreground/10 flex flex-col gap-1 p-4 ring-1",
        tone === "warning" && "ring-status-warning-foreground/40",
      )}
    >
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className="font-heading text-2xl font-semibold tabular-nums">
        {value}
      </span>
      {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
    </div>
  );
}
