import type { RouteObject } from "react-router";
import { AppShell } from "@/components/layout/app-shell";
import { ApprovalsPage } from "@/features/approvals/pages/approvals-page";
import { AuditPage } from "@/features/audit/pages/audit-page";
import { ApiRegistryPage } from "@/features/api-registry/pages/api-registry-page";
import { LoginPage } from "@/features/identity/login-page";
import { RequireAdmin, RequireAuth } from "@/features/identity/session";
import { UsersPage } from "@/features/identity/users-page";
import { ModuleDetailPage } from "@/features/modules/pages/module-detail-page";
import { OverviewPage } from "@/features/overview/pages/overview-page";
import { RepoDetailPage } from "@/features/repos/pages/repo-detail-page";
import { ReposPage } from "@/features/repos/pages/repos-page";
import { RequirementsPage } from "@/features/requirements/pages/requirements-page";
import { SecurityPage } from "@/features/security/pages/security-page";
import { RunDetailPage } from "@/features/runs/pages/run-detail-page";
import { RunsPage } from "@/features/runs/pages/runs-page";
import { SharePage } from "@/features/share/pages/share-page";

export const appRoutes: RouteObject[] = [
  { path: "/login", element: <LoginPage /> },
  {
    path: "/share/:token",
    element: (
      <div className="bg-background min-h-svh">
        <SharePage />
      </div>
    ),
  },
  {
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { path: "/", element: <OverviewPage /> },
      { path: "/repos", element: <ReposPage /> },
      { path: "/repos/:repoId", element: <RepoDetailPage /> },
      { path: "/repos/:repoId/audit", element: <AuditPage /> },
      { path: "/repos/:repoId/requirements", element: <RequirementsPage /> },
      { path: "/repos/:repoId/apis", element: <ApiRegistryPage /> },
      { path: "/repos/:repoId/security", element: <SecurityPage /> },
      { path: "/modules/:moduleId", element: <ModuleDetailPage /> },
      { path: "/runs", element: <RunsPage /> },
      { path: "/runs/:runId", element: <RunDetailPage /> },
      { path: "/approvals", element: <ApprovalsPage /> },
      {
        path: "/users",
        element: (
          <RequireAdmin>
            <UsersPage />
          </RequireAdmin>
        ),
      },
    ],
  },
];
