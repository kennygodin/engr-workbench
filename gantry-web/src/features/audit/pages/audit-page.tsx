import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { HealthBadge, RepoStatusBadge } from "@/components/common/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { RiStackLine } from "@remixicon/react";
import { useRepo } from "@/features/repos/api";
import { timeAgo } from "@/lib/format";
import type { AuditItem } from "@/lib/types";
import { useAssistAudit, useAudits, useStartAudit } from "../api";

export function AuditPage() {
  const { repoId = "" } = useParams();
  const repo = useRepo(repoId);
  const audits = useAudits(repoId);
  const start = useStartAudit(repoId);

  if (repo.isPending) return <LoadingBlock rows={6} />;
  if (repo.error) return <ErrorBlock error={repo.error} />;
  if (audits.isPending) return <LoadingBlock rows={6} />;
  if (audits.error) return <ErrorBlock error={audits.error} />;

  const report = audits.data;
  const items = report?.items ?? [];
  const avg =
    items.length > 0
      ? Math.round(
          (items.reduce((sum, item) => sum + item.score, 0) / items.length) *
            10,
        ) / 10
      : null;
  const counts = items.reduce<Record<string, number>>((acc, item) => {
    acc[item.status] = (acc[item.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Repositories", to: "/repos" },
          { label: repo.data.fullName, to: `/repos/${repoId}` },
          { label: "Audit" },
        ]}
        title="Audit & readiness"
        meta={
          <>
            <RepoStatusBadge status={repo.data.status} />
            {report ? (
              <span className="flex items-center gap-1">
                <span className="font-semibold tabular-nums">{avg}/100</span>
                average · {items.length} rows
              </span>
            ) : null}
            {items.length > 0 ? (
              <span className="flex items-center gap-2">
                {counts.good ? (
                  <span className="text-emerald-600">{counts.good} good</span>
                ) : null}
                {counts.warning ? (
                  <span className="text-amber-600">
                    {counts.warning} warning
                  </span>
                ) : null}
                {counts.critical ? (
                  <span className="text-red-600">
                    {counts.critical} critical
                  </span>
                ) : null}
                {counts.unknown ? (
                  <span className="text-muted-foreground">
                    {counts.unknown} unknown
                  </span>
                ) : null}
              </span>
            ) : null}
            <span>Last audit {timeAgo(report?.createdAt ?? null)}</span>
          </>
        }
        actions={
          <Button
            variant="outline"
            disabled={repo.data.status !== "ready" || start.isPending}
            onClick={() =>
              start.mutate(undefined, {
                onSuccess: () => toast.success("Audit started"),
                onError: (error) => toast.error(error.message),
              })
            }
          >
            {start.isPending ? <Spinner /> : null}
            {report ? "Re-run audit" : "Run audit"}
          </Button>
        }
      />

      <div className="flex flex-col gap-4 p-6">
        {repo.data.status !== "ready" && (
          <Alert variant="destructive">
            <AlertTitle>Repo not indexed yet</AlertTitle>
            <AlertDescription>
              Index the repository before auditing it.
            </AlertDescription>
          </Alert>
        )}

        {report?.summary ? (
          <div className="text-muted-foreground flex items-center gap-2 text-sm">
            <span className="bg-foreground/80 h-1.5 w-1.5 rounded-full" />
            {report.summary}
          </div>
        ) : null}

        {items.length > 0 ? (
          <div className="border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8/12">Item</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-1/12 text-right">Score</TableHead>
                  <TableHead>Comments / recommendations</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <AuditRow key={item.id} item={item} repoId={repoId} />
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <EmptyState
            icon={<RiStackLine />}
            title={
              report?.error
                ? "Audit failed"
                : report
                  ? "Audit running"
                  : "No audit yet"
            }
            description={
              report?.error
                ? report.error
                : report
                  ? "The scorecard is being generated. This page refreshes automatically."
                  : "Run an audit to score the repo's readiness."
            }
          />
        )}
      </div>
    </>
  );
}

function AuditRow({ item, repoId }: { item: AuditItem; repoId: string }) {
  const navigate = useNavigate();
  const assist = useAssistAudit(repoId);
  const start = useStartAudit(repoId);
  const canAssist = Boolean(item.recommendation.trim());

  return (
    <TableRow>
      <TableCell>
        <span className="font-medium">{item.title}</span>
        {item.evidence ? (
          <span className="text-muted-foreground block max-w-[320px] truncate text-[11px]">
            {item.evidence}
          </span>
        ) : null}
      </TableCell>
      <TableCell>
        <HealthBadge health={item.status} />
      </TableCell>
      <TableCell className="text-right tabular-nums">{item.score}%</TableCell>
      <TableCell className="text-muted-foreground max-w-[320px] truncate">
        {item.recommendation || "—"}
      </TableCell>
      <TableCell className="text-right">
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!canAssist || assist.isPending}
            onClick={() =>
              assist.mutate(item.id, {
                onSuccess: (run) => {
                  void navigate(`/runs/${run.id}`);
                  toast.success("Change run created");
                },
                onError: (error) => toast.error(error.message),
              })
            }
          >
            {assist.isPending ? <Spinner /> : "Assist to implement"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={start.isPending}
            onClick={() =>
              start.mutate(undefined, {
                onSuccess: () => toast.success("Audit started"),
                onError: (error) => toast.error(error.message),
              })
            }
          >
            {start.isPending ? <Spinner /> : "Re-run after implementation"}
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}
