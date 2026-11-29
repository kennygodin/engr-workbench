import { RiDeleteBinLine } from "@remixicon/react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/common/confirm-action";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useSessionContext } from "@/features/identity/session";
import type { Repo } from "@/lib/types";
import { useDeleteRepo } from "../api";

/** Admin only. Removes the repo and everything Gantry holds for it; GitHub is untouched. */
export function DeleteRepoButton({ repo }: { repo: Repo }) {
  const { user } = useSessionContext();
  const remove = useDeleteRepo(repo.id);
  const navigate = useNavigate();
  if (user?.role !== "admin") return null;

  return (
    <ConfirmAction
      trigger={
        <Button variant="outline" disabled={remove.isPending}>
          {remove.isPending ? (
            <Spinner />
          ) : (
            <RiDeleteBinLine data-icon="inline-start" />
          )}
          Delete
        </Button>
      }
      title={`Delete ${repo.fullName}?`}
      description={
        <>
          This removes the repository from Gantry for good: its modules,
          requirements, runs, test cases, alerts and deployment history, plus
          the local clone and run worktrees.{" "}
          {repo.localOnly
            ? "A folder you added yourself is not touched, but a project Gantry created for you under ~/.gantry/projects is deleted."
            : "The GitHub repository and any open pull requests are not touched."}{" "}
          This cannot be undone.
        </>
      }
      confirmLabel="Delete repository"
      destructive
      onConfirm={() =>
        remove.mutate(undefined, {
          onSuccess: (result) => {
            toast.success(
              `Deleted ${result.deleted} (${result.runs} run${result.runs === 1 ? "" : "s"})`,
            );
            navigate("/repos");
          },
          onError: (error) => toast.error(error.message),
        })
      }
    />
  );
}
