import {
  RiAddLine,
  RiGitRepositoryLine,
  RiDownloadLine,
} from "@remixicon/react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { RepoStatusBadge } from "@/components/common/status-badge";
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
import { shortSha, timeAgo } from "@/lib/format";
import { useRepos, useImportAll } from "../api";
import { ConnectRepoDialog } from "../components/connect-repo-dialog";
import { NewProjectDialog } from "../components/new-project-dialog";

export function ReposPage() {
  const repos = useRepos();
  const importAll = useImportAll();
  const navigate = useNavigate();

  const connectButton = (
    <Button>
      <RiAddLine data-icon="inline-start" />
      Connect repository
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Repositories"
        description="Repositories Gantry has mapped. Open one to see its modules and request changes."
        actions={
          <>
            <Button
              variant="outline"
              onClick={() =>
                importAll.mutate(undefined, {
                  onSuccess: (result) =>
                    toast.success(
                      `Connected ${result.created.length} of ${result.total} GitHub repos`,
                    ),
                  onError: (error) => toast.error(error.message),
                })
              }
              disabled={importAll.isPending}
            >
              {importAll.isPending && <Spinner />}
              <RiDownloadLine data-icon="inline-start" />
              Import all
            </Button>
            <NewProjectDialog
              trigger={<Button variant="outline">New project</Button>}
            />
            <ConnectRepoDialog trigger={connectButton} />
          </>
        }
      />
      {repos.isPending ? (
        <LoadingBlock />
      ) : repos.error ? (
        <ErrorBlock error={repos.error} />
      ) : repos.data.length === 0 ? (
        <div className="p-6">
          <EmptyState
            icon={<RiGitRepositoryLine />}
            title="No repositories yet"
            description="Connect one from GitHub. Gantry will clone it and map it into modules."
            action={<ConnectRepoDialog trigger={connectButton} />}
          />
        </div>
      ) : (
        <div className="p-6">
          <div className="border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Repository</TableHead>
                  <TableHead>Stack</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Modules</TableHead>
                  <TableHead>Indexed commit</TableHead>
                  <TableHead className="text-right">Last indexed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {repos.data.map((repo) => (
                  <TableRow
                    key={repo.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/repos/${repo.id}`)}
                  >
                    <TableCell className="font-mono text-xs font-medium">
                      {repo.fullName}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {[repo.language, ...repo.frameworks.slice(0, 2)]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </TableCell>
                    <TableCell>
                      <RepoStatusBadge status={repo.status} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {repo._count?.modules ?? 0}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-2xs font-mono">
                      {repo.defaultBranch}@{shortSha(repo.lastIndexedSha)}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-right">
                      {timeAgo(repo.lastIndexedAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </>
  );
}
