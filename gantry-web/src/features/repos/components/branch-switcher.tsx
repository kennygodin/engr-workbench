import { useState } from "react";

import { toast } from "sonner";
import { BranchSelect } from "@/components/branch-select";

import { Button } from "@/components/ui/button";

import { useRepoBranches, useSwitchBranch } from "../api";

/** Change the branch Gantry works on. Switching re-indexes the repo on the new branch. */
export function BranchSwitcher({
  repoId,
  current,
}: {
  repoId: string;
  current: string;
}) {
  const branches = useRepoBranches(repoId);
  const switchBranch = useSwitchBranch(repoId);
  const [picked, setPicked] = useState<string | null>(null);
  const value = picked ?? current;
  return (
    <span className="flex items-center gap-1.5">
      <BranchSelect
        value={value}
        branches={branches.data?.branches}
        loading={branches.isPending}
        onChange={setPicked}
        disabled={switchBranch.isPending}
      />
      {value !== current && (
        <Button
          size="xs"
          disabled={switchBranch.isPending}
          onClick={() =>
            switchBranch.mutate(value, {
              onSuccess: () => {
                setPicked(null);
                toast.success(`Re-indexing on ${value}`);
              },
              onError: (error) => toast.error(error.message),
            })
          }
        >
          Switch and re-index
        </Button>
      )}
    </span>
  );
}
