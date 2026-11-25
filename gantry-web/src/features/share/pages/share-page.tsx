import { RiShareForwardLine } from "@remixicon/react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { HealthBadge } from "@/components/common/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api-client";

type SharedModule = {
  name: string;
  summary: string;
  health: "good" | "warning" | "critical" | "unknown";
  userStories: string[];
  acceptanceCriteria: string[];
  screens: { name: string; title: string | null; path: string }[];
};

type SharedSnapshot = {
  exportedAt: string;
  repo: { fullName: string; status: string; language: string | null };
  modules: SharedModule[];
  audit: { items: { title: string; score: number; status: string }[] } | null;
};

/** Public read-only view of a shared catalog snapshot (P4). */
export function SharePage() {
  const { token = "" } = useParams();
  const shared = useQuery({
    queryKey: ["share", token],
    queryFn: () => api.get<SharedSnapshot>(`/public/share/${token}`),
  });

  if (shared.isPending) return <LoadingBlock rows={6} />;
  if (shared.error) return <ErrorBlock error={shared.error} />;
  const data = shared.data;

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Shared catalog" }]}
        title={<span className="font-mono">{data.repo.fullName}</span>}
        description={`Snapshot exported ${new Date(data.exportedAt).toLocaleString()}`}
        meta={
          <>
            <Badge variant="outline">Read-only</Badge>
            <span>Status: {data.repo.status}</span>
          </>
        }
      />
      <div className="grid gap-4 p-6 md:grid-cols-2">
        {data.modules.length === 0 ? (
          <EmptyState
            icon={<RiShareForwardLine />}
            title="No modules in this snapshot"
          />
        ) : (
          data.modules.map((module) => (
            <Card key={module.name}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-2">
                  {module.name}
                  <HealthBadge health={module.health} />
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 text-xs">
                <p className="text-muted-foreground">{module.summary}</p>
                {module.userStories.length > 0 && (
                  <div>
                    <div className="text-[10px] font-medium tracking-wider uppercase">
                      User stories
                    </div>
                    <ul className="mt-1 flex flex-col gap-1">
                      {module.userStories.map((story) => (
                        <li key={story} className="border-l-2 pl-2">
                          {story}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {module.acceptanceCriteria.length > 0 && (
                  <div>
                    <div className="text-[10px] font-medium tracking-wider uppercase">
                      Acceptance criteria
                    </div>
                    <ul className="mt-1 flex flex-col gap-1">
                      {module.acceptanceCriteria.map((criterion) => (
                        <li key={criterion} className="border-l-2 pl-2">
                          {criterion}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {module.screens.length > 0 && (
                  <div className="text-muted-foreground font-mono text-[11px]">
                    {module.screens
                      .map((screen) => screen.title ?? screen.name)
                      .join(" · ")}
                  </div>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>
      {data.audit?.items.length ? (
        <div className="px-6 pb-6">
          <Card>
            <CardHeader>
              <CardTitle>Audit scorecard</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-1.5 text-xs">
              {data.audit.items.map((item) => (
                <div key={item.title} className="flex justify-between gap-3">
                  <span>{item.title}</span>
                  <span className="tabular-nums">{item.score}%</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </>
  );
}
