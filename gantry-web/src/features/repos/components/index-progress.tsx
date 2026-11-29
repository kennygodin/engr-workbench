import { toast } from "sonner";
import { ConfirmAction } from "@/components/common/confirm-action";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useCancelRun, useRunEvents } from "@/features/runs/api";
import { Link } from "react-router";

/** Banner while a repo is being cloned and indexed: latest log line, live log link, cancel. */
export function IndexProgress({ runId }: { runId: string }) {
  const { events } = useRunEvents(runId);
  const cancel = useCancelRun(runId);
  const latest = [...events]
    .reverse()
    .find((event) => event.type === "log" || event.type === "step");
  return (
    <Alert>
      <Spinner />
      <AlertTitle>Mapping this repository</AlertTitle>
      <AlertDescription>
        <span className="block truncate font-mono">
          {latest?.message ?? "Starting…"}
        </span>
        <span className="mt-1 flex items-center gap-3">
          <Link className="underline" to={`/runs/${runId}`}>
            Watch the live log
          </Link>
          <ConfirmAction
            trigger={
              <Button variant="outline" size="xs" disabled={cancel.isPending}>
                Cancel
              </Button>
            }
            title="Cancel indexing?"
            description="The clone or agent stops. You can re-index later."
            confirmLabel="Cancel indexing"
            destructive
            onConfirm={() =>
              cancel.mutate(undefined, {
                onSuccess: () => toast.success("Indexing cancelled"),
                onError: (error) => toast.error(error.message),
              })
            }
          />
        </span>
      </AlertDescription>
    </Alert>
  );
}
