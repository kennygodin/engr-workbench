import { memo, useEffect, useRef } from "react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import type { RunEvent } from "@/lib/types";

const TYPE_CLASS: Record<string, string> = {
  status: "text-primary font-semibold",
  step: "text-foreground font-medium",
  text: "text-foreground whitespace-pre-wrap",
  tool: "text-muted-foreground",
  log: "text-muted-foreground",
  error: "text-destructive",
};

const PREFIX: Record<string, string> = {
  status: "●",
  step: "▸",
  tool: "›",
  error: "✕",
};

/** Terminal-style live log. Sticks to the bottom unless the reader has scrolled up. */
export function LogConsole({
  events,
  connected,
  className,
}: {
  events: RunEvent[];
  connected: boolean;
  className?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const el = scroller.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [events.length]);

  return (
    <div className={cn("bg-muted/30 flex min-h-0 flex-col border", className)}>
      <div className="text-muted-foreground flex items-center justify-between border-b px-3 py-1.5 text-xs">
        <span>{events.length} events</span>
        <span className="flex items-center gap-1.5">
          <span
            className={cn(
              "size-1.5",
              connected
                ? "bg-status-success-foreground"
                : "bg-muted-foreground",
            )}
          />
          {connected ? "Live" : "Reconnecting"}
        </span>
      </div>
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          pinned.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="code-scroll text-2xs min-h-0 flex-1 overflow-auto p-3 font-mono leading-5"
      >
        {events.length === 0 && (
          <div className="text-muted-foreground">Waiting for output…</div>
        )}
        {events.map((event) => (
          <LogLine key={event.id} event={event} />
        ))}
      </div>
    </div>
  );
}

/** One log line. Memoised so a new line doesn't re-render the lines above it. */
const LogLine = memo(function LogLine({ event }: { event: RunEvent }) {
  return (
    <div className="flex gap-3">
      <span className="text-muted-foreground/60 shrink-0 tabular-nums select-none">
        {format(new Date(event.at), "HH:mm:ss")}
      </span>
      <span
        className={cn(
          "min-w-0 break-words",
          TYPE_CLASS[event.type] ?? "text-foreground",
        )}
      >
        {PREFIX[event.type] ? `${PREFIX[event.type]} ` : ""}
        {event.message}
      </span>
    </div>
  );
});
