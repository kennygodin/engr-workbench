import { useParams } from "react-router";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { useRepo } from "@/features/repos/api";
import { ApiRegistryPanel } from "../components/api-registry-panel";

/** Standalone deep link; the same panel is also a tab on the repo detail page. */
export function ApiRegistryPage() {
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
          { label: "APIs" },
        ]}
        title="Third-party API registry"
        meta={<span>Provider · auth · owner · docs</span>}
      />
      <div className="p-6">
        <ApiRegistryPanel repo={repo.data} />
      </div>
    </>
  );
}
