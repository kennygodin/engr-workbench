import { useParams } from "react-router";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { RepoStatusBadge } from "@/components/common/status-badge";
import { useRepo } from "@/features/repos/api";
import { RequirementsPanel } from "../components/requirements-panel";

/** Standalone deep link; the same panel is also a tab on the repo detail page. */
export function RequirementsPage() {
  const { repoId = "" } = useParams();
  const repo = useRepo(repoId);

  if (repo.isPending) return <LoadingBlock rows={5} />;
  if (repo.error) return <ErrorBlock error={repo.error} />;

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Repositories", to: "/repos" },
          { label: repo.data.fullName, to: `/repos/${repoId}` },
          { label: "Requirements" },
        ]}
        title="Requirements & documentation"
        meta={<RepoStatusBadge status={repo.data.status} />}
      />
      <div className="p-6">
        <RequirementsPanel repo={repo.data} />
      </div>
    </>
  );
}
