import { useMemo, useState } from "react";
import { RiLockLine, RiSearchLine } from "@remixicon/react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { BranchSelect } from "@/components/branch-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { timeAgo } from "@/lib/format";
import type { GithubRepo } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  useConnectRepo,
  useGithubBranches,
  useGithubOwners,
  useGithubRepos,
  useRepos,
} from "../api";

export function ConnectRepoDialog({
  trigger,
}: {
  trigger: React.ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [pickedOwner, setPickedOwner] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  // The repo being connected and the branch chosen for it (null = GitHub's default).
  const [picking, setPicking] = useState<GithubRepo | null>(null);
  const [branch, setBranch] = useState<string | null>(null);
  const branches = useGithubBranches(
    picking?.fullName ?? null,
    picking?.defaultBranch,
  );
  const owners = useGithubOwners();
  const owner = pickedOwner ?? owners.data?.[0] ?? null;
  const repos = useGithubRepos(open ? owner : null);
  const connected = useRepos();
  const connect = useConnectRepo();
  const navigate = useNavigate();

  const connectedNames = new Set(connected.data?.map((repo) => repo.fullName));
  const filtered = useMemo(
    () =>
      (repos.data ?? []).filter((repo) =>
        repo.fullName.toLowerCase().includes(search.trim().toLowerCase()),
      ),
    [repos.data, search],
  );

  const onConnect = (fullName: string, branch?: string) =>
    connect.mutate(
      { fullName, branch },
      {
        onSuccess: ({ repo }) => {
          toast.success(`Connected ${repo.fullName}. Indexing has started.`);
          setOpen(false);
          void navigate(`/repos/${repo.id}`);
        },
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-w-2xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Connect a repository</DialogTitle>
          <DialogDescription>
            Gantry clones it, maps it into modules, and keeps the map up to
            date.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-1.5">
          {owners.isPending && <Spinner />}
          {owners.data?.map((name) => (
            <Button
              key={name}
              size="xs"
              variant={name === owner ? "default" : "outline"}
              onClick={() => setPickedOwner(name)}
            >
              {name}
            </Button>
          ))}
        </div>

        <div className="relative">
          <RiSearchLine className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search repositories"
            className="pl-8"
          />
        </div>

        <div className="max-h-[380px] overflow-auto border">
          {repos.isPending && (
            <div className="text-muted-foreground flex items-center gap-2 p-4 text-xs">
              <Spinner /> Loading repositories from GitHub…
            </div>
          )}
          {repos.error && (
            <p className="text-destructive p-4 text-xs">
              {repos.error.message}
            </p>
          )}
          {filtered.map((repo) => {
            const isConnected = connectedNames.has(repo.fullName);
            return (
              <div
                key={repo.fullName}
                className={cn(
                  "flex items-center gap-3 border-b px-3 py-2.5 last:border-b-0",
                )}
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-1.5 font-mono text-xs">
                    {repo.isPrivate && (
                      <RiLockLine className="text-muted-foreground size-3" />
                    )}
                    {repo.fullName}
                  </span>
                  <span className="text-muted-foreground truncate text-[11px]">
                    {[
                      repo.language,
                      repo.defaultBranch,
                      `updated ${timeAgo(repo.updatedAt)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                {isConnected ? (
                  <Badge variant="neutral">Connected</Badge>
                ) : picking?.fullName === repo.fullName ? (
                  <div className="flex items-center gap-2">
                    <BranchSelect
                      value={branch ?? repo.defaultBranch}
                      branches={branches.data}
                      loading={branches.isPending}
                      onChange={setBranch}
                    />
                    <Button
                      size="xs"
                      disabled={connect.isPending}
                      onClick={() =>
                        onConnect(repo.fullName, branch ?? repo.defaultBranch)
                      }
                    >
                      {connect.isPending ? <Spinner /> : null}
                      Connect
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => setPicking(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={connect.isPending}
                    onClick={() => {
                      setPicking(repo);
                      setBranch(null);
                    }}
                  >
                    Connect…
                  </Button>
                )}
              </div>
            );
          })}
          {repos.data && filtered.length === 0 && (
            <p className="text-muted-foreground p-4 text-xs">
              No repositories match.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
