import { useNavigate } from "react-router";
import { RunStatusBadge } from "@/components/common/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { firstLine, timeAgo, usd } from "@/lib/format";
import type { Run } from "@/lib/types";

export function RunsTable({
  runs,
  showRepo = true,
}: {
  runs: Run[];
  showRepo?: boolean;
}) {
  const navigate = useNavigate();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Request</TableHead>
          {showRepo && <TableHead>Repository</TableHead>}
          <TableHead>Module</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Cost</TableHead>
          <TableHead className="text-right">Started</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {runs.map((run) => (
          <TableRow
            key={run.id}
            className="cursor-pointer"
            onClick={() => navigate(`/runs/${run.id}`)}
          >
            <TableCell className="max-w-[360px] truncate font-medium">
              {run.kind === "index" ? (
                <span className="text-muted-foreground">Index repository</span>
              ) : (
                firstLine(run.prompt)
              )}
            </TableCell>
            {showRepo && (
              <TableCell className="text-muted-foreground font-mono text-[11px]">
                {run.repo?.fullName}
              </TableCell>
            )}
            <TableCell className="text-muted-foreground">
              {run.module?.name ?? "—"}
            </TableCell>
            <TableCell>
              <RunStatusBadge status={run.status} />
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {usd(run.costUsd)}
            </TableCell>
            <TableCell className="text-muted-foreground text-right">
              {timeAgo(run.createdAt)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
