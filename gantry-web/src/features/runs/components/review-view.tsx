import { Badge } from "@/components/ui/badge";
import type { CheckerVerdict } from "@/lib/types";

export function ReviewView({ verdict }: { verdict: CheckerVerdict }) {
  const blockers = verdict.comments.filter((c) => c.severity === "blocker");
  const suggestions = verdict.comments.filter(
    (c) => c.severity === "suggestion",
  );
  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div className="flex items-start gap-3 border p-4">
        <Badge variant={verdict.verdict === "approve" ? "success" : "danger"}>
          {verdict.verdict === "approve" ? "Approved" : "Rejected"}
        </Badge>
        <p className="text-xs leading-relaxed">{verdict.summary}</p>
      </div>
      {[...blockers, ...suggestions].map((comment, index) => (
        <div key={index} className="flex flex-col gap-1.5 border p-3">
          <div className="flex items-center gap-2">
            <Badge
              variant={comment.severity === "blocker" ? "danger" : "neutral"}
            >
              {comment.severity === "blocker" ? "Blocker" : "Suggestion"}
            </Badge>
            <span className="text-muted-foreground font-mono text-[11px]">
              {comment.file}
              {comment.line ? `:${comment.line}` : ""}
            </span>
          </div>
          <p className="text-xs">{comment.comment}</p>
        </div>
      ))}
      {verdict.comments.length === 0 && (
        <p className="text-muted-foreground text-xs">No comments.</p>
      )}
    </div>
  );
}
