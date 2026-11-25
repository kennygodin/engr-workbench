import { RiHistoryLine } from "@remixicon/react";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { timeAgo } from "@/lib/format";
import { useActivity } from "../api";

/** Read-only chronological record of catalog edits and approvals (P5). */
export function ActivityList({ repoId }: { repoId: string }) {
  const activity = useActivity(repoId);

  if (activity.isPending) return <LoadingBlock rows={4} />;
  if (activity.error) return <ErrorBlock error={activity.error} />;
  const entries = activity.data ?? [];
  if (entries.length === 0) {
    return (
      <EmptyState
        icon={<RiHistoryLine />}
        title="No activity yet"
        description="Catalog edits and approvals will appear here."
      />
    );
  }

  return (
    <div className="border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-32">When</TableHead>
            <TableHead className="w-32">By</TableHead>
            <TableHead className="w-44">Action</TableHead>
            <TableHead>What happened</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell className="text-muted-foreground text-[11px] whitespace-nowrap">
                {timeAgo(entry.createdAt)}
              </TableCell>
              <TableCell className="text-[11px]">{entry.actor}</TableCell>
              <TableCell>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {entry.action}
                </Badge>
              </TableCell>
              <TableCell className="text-xs whitespace-normal">
                {entry.summary}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
