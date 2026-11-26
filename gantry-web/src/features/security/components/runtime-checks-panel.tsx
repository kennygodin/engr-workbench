import { RiPulseLine } from "@remixicon/react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { timeAgo } from "@/lib/format";
import type { Repo, SecurityFinding, SecuritySeverity } from "@/lib/types";
import {
  useAssistSecurity,
  useIgnoreSecurityFinding,
  useRuntimeSecurity,
  useStartRuntimeCheck,
} from "../api";

const severityVariant: Record<
  SecuritySeverity,
  "danger" | "warning" | "info" | "neutral"
> = {
  critical: "danger",
  high: "danger",
  medium: "warning",
  low: "info",
  info: "neutral",
};

/** Live-environment checks (P12). Uses the same findings/Assist flow as static scans. */
export function RuntimeChecksPanel({
  repo,
  ignore,
}: {
  repo: Repo;
  ignore: ReturnType<typeof useIgnoreSecurityFinding>;
}) {
  const runtime = useRuntimeSecurity(repo.id);
  const start = useStartRuntimeCheck(repo.id);
  const target = repo.runtimeCheckUrl ?? repo.healthCheckUrl ?? null;
  const report = runtime.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Runtime checks</CardTitle>
        <CardDescription>
          Deterministic checks of the deployed URL: security headers, exposed
          secrets, debug output and dependency advisories. No AI model required.
        </CardDescription>
        <CardAction>
          <Button
            variant="outline"
            disabled={!target || start.isPending}
            onClick={() =>
              start.mutate(target ?? undefined, {
                onSuccess: () => toast.success("Runtime check started"),
                onError: (error) => toast.error(error.message),
              })
            }
          >
            {start.isPending ? <Spinner /> : null}
            {report ? "Re-run check" : "Run check"}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-[11px]">
          <span>
            Target:{" "}
            <code className="font-mono">{target ?? "Not configured"}</code>
          </span>
          <Badge variant={repo.runtimeCheckEnabled ? "success" : "neutral"}>
            {repo.runtimeCheckEnabled ? "scheduled" : "on-demand only"}
          </Badge>
          {report ? (
            <span>
              Last check {timeAgo(report.createdAt)} · {report.status}
              {report.targetUrl ? ` · ${report.targetUrl}` : ""}
            </span>
          ) : null}
        </div>

        {runtime.isPending ? <LoadingBlock rows={3} /> : null}
        {runtime.error ? <ErrorBlock error={runtime.error} /> : null}

        {report?.status === "failed" && (
          <Alert variant="destructive">
            <AlertTitle>Runtime check failed</AlertTitle>
            <AlertDescription>
              {report.error ?? "Unknown error"}
            </AlertDescription>
          </Alert>
        )}

        {report && report.findings.length > 0 ? (
          <div className="border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Severity</TableHead>
                  <TableHead className="w-28">Category</TableHead>
                  <TableHead>Finding</TableHead>
                  <TableHead className="w-40 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.findings.map((finding) => (
                  <RuntimeFindingRow
                    key={finding.id}
                    finding={finding}
                    repoId={repo.id}
                    ignore={ignore}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        ) : runtime.isSuccess && !runtime.isPending ? (
          <EmptyState
            icon={<RiPulseLine />}
            title={
              report?.status === "scanning" || report?.status === "pending"
                ? "Checking live endpoint…"
                : report
                  ? "No runtime findings"
                  : "No runtime check yet"
            }
            description={
              target
                ? "Run a check to inspect the deployed response without changing code."
                : "Set a runtime check URL or health check URL in the repo's run config."
            }
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function RuntimeFindingRow({
  finding,
  repoId,
  ignore,
}: {
  finding: SecurityFinding;
  repoId: string;
  ignore: ReturnType<typeof useIgnoreSecurityFinding>;
}) {
  const navigate = useNavigate();
  const assist = useAssistSecurity(repoId);
  const canAssist = Boolean(finding.recommendation?.trim());

  return (
    <TableRow className={finding.ignored ? "opacity-60" : ""}>
      <TableCell>
        <Badge variant={severityVariant[finding.severity]}>
          {finding.severity}
        </Badge>
      </TableCell>
      <TableCell>
        <Badge variant="outline">{finding.category}</Badge>
      </TableCell>
      <TableCell>
        <span className="font-medium">{finding.title}</span>
        {finding.ignored && (
          <Badge variant="neutral" className="ml-2">
            ignored
          </Badge>
        )}
        {finding.description && (
          <span className="text-muted-foreground block text-[11px]">
            {finding.description}
          </span>
        )}
        {finding.evidence && (
          <code className="text-muted-foreground mt-1 block max-w-[420px] font-mono text-[10px] break-all">
            {finding.evidence}
          </code>
        )}
        {finding.recommendation && (
          <span className="text-muted-foreground mt-1 block text-[11px]">
            → {finding.recommendation}
          </span>
        )}
      </TableCell>
      <TableCell>
        <div className="flex justify-end gap-1">
          <Button
            size="xs"
            variant="outline"
            disabled={!canAssist || assist.isPending}
            onClick={() =>
              assist.mutate(finding.id, {
                onSuccess: (run) => {
                  void navigate(`/runs/${run.id}`);
                  toast.success("Change run created");
                },
                onError: (error) => toast.error(error.message),
              })
            }
          >
            {assist.isPending ? <Spinner /> : "Assist"}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={ignore.isPending}
            onClick={() =>
              ignore.mutate(
                { findingId: finding.id, ignored: !finding.ignored },
                {
                  onSuccess: () =>
                    toast.success(
                      finding.ignored ? "Finding restored" : "Finding ignored",
                    ),
                  onError: (error) => toast.error(error.message),
                },
              )
            }
          >
            {finding.ignored ? "Restore" : "Ignore"}
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}
