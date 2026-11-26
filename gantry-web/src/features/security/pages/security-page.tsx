import { useState } from "react";
import { RiShieldCheckLine } from "@remixicon/react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { RepoStatusBadge } from "@/components/common/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useRepo } from "@/features/repos/api";
import { timeAgo } from "@/lib/format";
import type {
  SecurityCategory,
  SecurityFinding,
  SecuritySeverity,
} from "@/lib/types";
import { RuntimeChecksPanel } from "../components/runtime-checks-panel";
import {
  SecurityGateBadge,
  SecurityGateBanner,
} from "../components/security-gate";
import {
  useAssistSecurity,
  useIgnoreSecurityFinding,
  useSecurity,
  useSecurityGate,
  useStartSecurityScan,
} from "../api";

const SEVERITIES: SecuritySeverity[] = [
  "critical",
  "high",
  "medium",
  "low",
  "info",
];
const CATEGORIES: SecurityCategory[] = [
  "secret",
  "sast",
  "dependency",
  "config",
];

const severityVariant = {
  critical: "danger",
  high: "danger",
  medium: "warning",
  low: "info",
  info: "neutral",
} as const;

export function SecurityPage() {
  const { repoId = "" } = useParams();
  const repo = useRepo(repoId);
  const security = useSecurity(repoId);
  const gate = useSecurityGate(repoId);
  const start = useStartSecurityScan(repoId);
  const ignore = useIgnoreSecurityFinding(repoId);
  const [severity, setSeverity] = useState("all");
  const [category, setCategory] = useState("all");

  if (repo.isPending) return <LoadingBlock rows={6} />;
  if (repo.error) return <ErrorBlock error={repo.error} />;
  if (security.isPending || gate.isPending) return <LoadingBlock rows={6} />;
  if (security.error) return <ErrorBlock error={security.error} />;
  if (gate.error) return <ErrorBlock error={gate.error} />;

  const report = security.data;
  const findings = (report?.findings ?? []).filter(
    (finding) =>
      (severity === "all" || finding.severity === severity) &&
      (category === "all" || finding.category === category),
  );
  const counts = (report?.findings ?? []).reduce<Record<string, number>>(
    (acc, finding) => {
      acc[finding.severity] = (acc[finding.severity] ?? 0) + 1;
      return acc;
    },
    {},
  );

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Repositories", to: "/repos" },
          { label: repo.data.fullName, to: `/repos/${repoId}` },
          { label: "Security" },
        ]}
        title="Security"
        description="Static checks for hard-coded secrets, unsafe code patterns and dependency hygiene, plus live runtime checks of the deployed URL. No AI model required."
        meta={
          <>
            <RepoStatusBadge status={repo.data.status} />
            <SecurityGateBadge repoId={repoId} />
            {report?.status === "completed" ? (
              <span className="flex items-center gap-2">
                {(["critical", "high", "medium", "low"] as const).map(
                  (level) =>
                    counts[level] ? (
                      <Badge key={level} variant={severityVariant[level]}>
                        {counts[level]} {level}
                      </Badge>
                    ) : null,
                )}
                {!SEVERITIES.some((level) => counts[level]) && (
                  <span className="text-muted-foreground text-xs">
                    No findings
                  </span>
                )}
              </span>
            ) : null}
            {report ? (
              <span className="text-muted-foreground text-xs">
                Last scan {timeAgo(report.createdAt)} · {report.status}
              </span>
            ) : null}
          </>
        }
        actions={
          <Button
            variant="outline"
            disabled={repo.data.status !== "ready" || start.isPending}
            onClick={() =>
              start.mutate(undefined, {
                onSuccess: () => toast.success("Security scan started"),
                onError: (error) => toast.error(error.message),
              })
            }
          >
            {start.isPending ? <Spinner /> : null}
            {report ? "Re-run scan" : "Run scan"}
          </Button>
        }
      />

      <div className="flex flex-col gap-4 p-6">
        <SecurityGateBanner repoId={repoId} />
        {repo.data.status !== "ready" && (
          <Alert variant="destructive">
            <AlertTitle>Repo not indexed yet</AlertTitle>
            <AlertDescription>
              Index the repository before scanning it.
            </AlertDescription>
          </Alert>
        )}

        {report?.status === "failed" && (
          <Alert variant="destructive">
            <AlertTitle>Scan failed</AlertTitle>
            <AlertDescription>
              {report.error ?? "Unknown error"}
            </AlertDescription>
          </Alert>
        )}

        {report?.summary && report.status === "completed" && (
          <p className="text-muted-foreground text-xs">{report.summary}</p>
        )}

        {report && report.findings.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-muted-foreground text-[11px]">
              Severity
            </label>
            <select
              className="border-border bg-background h-7 border px-2 text-[11px]"
              value={severity}
              onChange={(event) => setSeverity(event.target.value)}
            >
              <option value="all">all</option>
              {SEVERITIES.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
            <label className="text-muted-foreground ml-2 text-[11px]">
              Category
            </label>
            <select
              className="border-border bg-background h-7 border px-2 text-[11px]"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="all">all</option>
              {CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <span className="text-muted-foreground ml-auto text-[11px]">
              {findings.length} of {report.findings.length} findings
            </span>
          </div>
        )}

        {findings.length > 0 ? (
          <div className="border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Severity</TableHead>
                  <TableHead className="w-28">Category</TableHead>
                  <TableHead>Finding</TableHead>
                  <TableHead className="w-56">Location</TableHead>
                  <TableHead className="w-64 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {findings.map((finding) => (
                  <SecurityRow
                    key={finding.id}
                    finding={finding}
                    repoId={repoId}
                    ignore={ignore}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <EmptyState
            icon={<RiShieldCheckLine />}
            title={
              report?.status === "scanning" || report?.status === "pending"
                ? "Scanning…"
                : report
                  ? "No findings to show"
                  : "No security scan yet"
            }
            description={
              report
                ? "Try another severity/category filter, or re-run the scan after merging changes."
                : "Run a scan to check the repo for secrets, unsafe patterns and dependency issues."
            }
          />
        )}
      </div>
      <div className="p-6 pt-0">
        <RuntimeChecksPanel repo={repo.data} ignore={ignore} />
      </div>
    </>
  );
}

function SecurityRow({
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
      <TableCell className="font-mono text-[11px]">
        {finding.file ?? "—"}
        {finding.line ? `:${finding.line}` : ""}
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
                      finding.ignored
                        ? "Finding restored"
                        : "Finding ignored; gate updated",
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
