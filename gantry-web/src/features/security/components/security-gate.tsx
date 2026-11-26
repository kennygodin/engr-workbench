import { Link } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { useSecurityGate } from "../api";

/** Compact gate status for a repo header. */
export function SecurityGateBadge({ repoId }: { repoId: string }) {
  const gate = useSecurityGate(repoId);
  if (gate.isPending || !gate.data) {
    return <Badge variant="neutral">gate loading</Badge>;
  }
  return (
    <Badge variant={gate.data.allowed ? "success" : "danger"}>
      gate {gate.data.allowed ? "open" : "blocked"}
    </Badge>
  );
}

/** Explains why a deploy would be blocked, with a shortcut to the findings. */
export function SecurityGateBanner({ repoId }: { repoId: string }) {
  const gate = useSecurityGate(repoId);
  if (gate.isPending || !gate.data) return null;
  const status = gate.data;
  return (
    <Alert variant={status.allowed ? "default" : "destructive"}>
      <AlertTitle>
        Deployment gate: {status.allowed ? "open" : "blocked"}
      </AlertTitle>
      <AlertDescription>
        {status.reason}
        {status.blockingCount > 0 && (
          <>
            {" "}
            <Link
              className="underline underline-offset-2"
              to={`/repos/${repoId}/security`}
            >
              Review findings
            </Link>
          </>
        )}
      </AlertDescription>
    </Alert>
  );
}
