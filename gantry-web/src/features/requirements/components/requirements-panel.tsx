import { LoadingBlock, ErrorBlock } from "@/components/common/query-state";
import type { Repo } from "@/lib/types";
import { useModules } from "@/features/modules/api";
import { useRequirementsOverview } from "../api";
import { DocumentsSection } from "./documents-section";
import { RequirementsSection } from "./requirements-section";

export function RequirementsPanel({ repo }: { repo: Repo }) {
  const overview = useRequirementsOverview(repo.id);
  const modules = useModules(repo.id);
  if (overview.isPending) return <LoadingBlock rows={5} />;
  if (overview.error) return <ErrorBlock error={overview.error} />;

  const moduleList = modules.data ?? [];
  const moduleOptions = [
    { value: "", label: "Whole repository" },
    ...moduleList.map((module) => ({ value: module.id, label: module.name })),
  ];
  const stories = moduleList.flatMap((module) => [
    ...(module.userStories ?? []),
    ...(module.features ?? []).flatMap((feature) => feature.userStories ?? []),
  ]);

  return (
    <div className="flex max-w-6xl flex-col gap-4">
      <RequirementsSection
        repo={repo}
        requirements={overview.data.requirements}
        moduleOptions={moduleOptions}
        stories={stories}
      />
      <DocumentsSection
        repo={repo}
        documents={overview.data.documents}
        moduleOptions={moduleOptions}
      />
    </div>
  );
}
