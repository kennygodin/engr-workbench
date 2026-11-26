import { useState } from "react";
import { RiPencilLine } from "@remixicon/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DiffViewer } from "@/components/common/diff-viewer";
import { useActor } from "@/features/identity/actor";
import type { Run } from "@/lib/types";
import { useEditDiff } from "../api";

/** Read-only diff until approval, with a review-only in-place edit (P17). */
export function EditableDiffView({ run }: { run: Run }) {
  const [editing, setEditing] = useState(false);
  const { actor } = useActor();
  const edit = useEditDiff(run.id);
  const [draft, setDraft] = useState(run.diff ?? "");
  const diff = run.diff;
  if (!diff) return null;

  const canEdit = run.status === "awaiting_change_approval";
  if (!canEdit || !editing) {
    return (
      <div className="flex h-full min-h-[480px] flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          {run.diffEditedBy ? (
            <p className="text-muted-foreground text-xs">
              Review diff edited by {run.diffEditedBy}
              {run.diffEditedAt
                ? ` at ${new Date(run.diffEditedAt).toLocaleString()}`
                : ""}
              .
            </p>
          ) : (
            <span />
          )}
          {canEdit && (
            <Button variant="outline" onClick={() => setEditing(true)}>
              <RiPencilLine data-icon="inline-start" />
              Edit diff
            </Button>
          )}
        </div>
        <DiffViewer patch={diff} />
      </div>
    );
  }

  const save = () => {
    const patch = draft.trim();
    if (
      !patch.includes("@@") ||
      !patch.includes("---") ||
      !patch.includes("+++")
    ) {
      toast.error("Keep a unified patch with --- / +++ headers and an @@ hunk");
      return;
    }
    edit.mutate(
      { diff: patch, actor },
      {
        onSuccess: () => {
          setEditing(false);
          toast.success("Review diff saved");
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  return (
    <div className="flex h-full min-h-[480px] flex-col gap-3">
      <div className="bg-muted/30 flex flex-col gap-2 border p-3 text-xs">
        <span>
          This edits only what a reviewer sees before approving the pull
          request. It does not change the worktree or re-run the checker.
        </span>
        <span className="text-muted-foreground">
          Keep the unified patch format: file headers and @@ hunks.
        </span>
      </div>
      <Textarea
        aria-label="Review diff patch"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        className="code-scroll min-h-[420px] flex-1 font-mono text-[11.5px] leading-5 whitespace-pre"
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => setEditing(false)}>
          Cancel
        </Button>
        <Button disabled={edit.isPending} onClick={save}>
          {edit.isPending ? <span className="text-xs">Saving…</span> : null}
          Save diff
        </Button>
      </div>
    </div>
  );
}
