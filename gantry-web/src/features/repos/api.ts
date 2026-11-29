import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { api } from "@/lib/api-client";
import type { Deployment, GithubRepo, Repo, Run } from "@/lib/types";

const BUSY = ["pending", "cloning", "indexing"];

export const repoKeys = {
  all: ["repos"] as const,
  detail: (id: string) => ["repos", id] as const,
};

export function useRepos() {
  return useQuery({
    queryKey: repoKeys.all,
    queryFn: () => api.get<Repo[]>("/repos"),
    refetchInterval: (query) =>
      query.state.data?.some((repo) => BUSY.includes(repo.status))
        ? 3000
        : false,
  });
}

export function useRepo(id: string) {
  return useQuery({
    queryKey: repoKeys.detail(id),
    queryFn: () => api.get<Repo>(`/repos/${id}`),
    refetchInterval: (query) =>
      query.state.data && BUSY.includes(query.state.data.status) ? 3000 : false,
  });
}

export function useGithubOwners() {
  return useQuery({
    queryKey: ["github", "owners"],
    queryFn: () => api.get<string[]>("/github/owners"),
    staleTime: 10 * 60 * 1000,
  });
}

export function useGithubRepos(owner: string | null) {
  return useQuery({
    queryKey: ["github", "repos", owner],
    queryFn: () =>
      api.get<GithubRepo[]>(
        `/github/repos?owner=${encodeURIComponent(owner ?? "")}`,
      ),
    enabled: owner !== null,
    staleTime: 5 * 60 * 1000,
  });
}

type BranchList = { defaultBranch: string; branches: string[] };

/** Branches of a repo that is not connected yet, for the connect dialog. */
export function useGithubBranches(
  fullName: string | null,
  defaultBranch?: string,
) {
  return useQuery({
    queryKey: ["github", "branches", fullName],
    queryFn: () =>
      api.get<string[]>(
        `/github/branches?repo=${encodeURIComponent(fullName ?? "")}&default=${encodeURIComponent(defaultBranch ?? "")}`,
      ),
    enabled: fullName !== null,
    staleTime: 60 * 1000,
  });
}

/** Branches of a connected repo. */
export function useRepoBranches(id: string) {
  return useQuery({
    queryKey: ["repos", id, "branches"],
    queryFn: () =>
      api.get<BranchList & { workingBranch: string }>(`/repos/${id}/branches`),
    staleTime: 60 * 1000,
  });
}

export function useSwitchBranch(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (workingBranch: string) =>
      api.patch<Repo>(`/repos/${id}`, { workingBranch }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: repoKeys.detail(id) });
      void client.invalidateQueries({ queryKey: repoKeys.all });
      void client.invalidateQueries({ queryKey: ["runs"], exact: false });
    },
  });
}

export type LocalRepoInfo = {
  root: string;
  currentBranch: string | null;
  branches: string[];
  githubFullName: string | null;
};

/** Reads a folder on the API machine: is it a git repo, which branches, is it on GitHub. */
export function useInspectLocal() {
  return useMutation({
    mutationFn: (path: string) =>
      api.get<LocalRepoInfo>(
        `/repos/local/branches?path=${encodeURIComponent(path)}`,
      ),
  });
}

export function useAddLocalRepo() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; branch?: string }) =>
      api.post<{ repo: Repo; run: Run }>("/repos/local", input),
    onSuccess: () => client.invalidateQueries({ queryKey: repoKeys.all }),
  });
}

export function useConnectRepo() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { fullName: string; branch?: string }) =>
      api.post<{ repo: Repo; run: Run }>("/repos", input),
    onSuccess: () => client.invalidateQueries({ queryKey: repoKeys.all }),
  });
}

export function useReindexRepo(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<Run>(`/repos/${id}/index`),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: repoKeys.all });
      void client.invalidateQueries({ queryKey: ["runs"] });
    },
  });
}

export function useImportAll() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post<{ created: string[]; total: number }>("/repos/import"),
    onSuccess: () => void client.invalidateQueries({ queryKey: repoKeys.all }),
  });
}

export type RunConfig = Pick<
  Repo,
  | "installCommand"
  | "buildCommand"
  | "testCommand"
  | "deployCommand"
  | "deployEnvironment"
  | "rollbackCommand"
  | "previewCommand"
  | "previewPort"
  | "runtimeCheckUrl"
  | "runtimeCheckEnabled"
>;

export function useUpdateRunConfig(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (config: RunConfig) => api.patch<Repo>(`/repos/${id}`, config),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: repoKeys.detail(id) }),
  });
}

export type DeployInput = {
  actor: string;
  approvedBy?: string;
  override?: boolean;
  reason?: string;
};

function invalidateDeploy(
  client: ReturnType<typeof useQueryClient>,
  id: string,
) {
  void client.invalidateQueries({ queryKey: repoKeys.detail(id) });
  void client.invalidateQueries({ queryKey: ["repos"] });
  void client.invalidateQueries({ queryKey: ["repos", id, "activity"] });
  void client.invalidateQueries({ queryKey: ["repos", id, "deployments"] });
}

/** Runs the repo's deployCommand and records a deployment (P8/P10). */
export function useDeployRepo(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: DeployInput) =>
      api.post<Repo>(`/repos/${id}/deploy`, input),
    onSuccess: () => invalidateDeploy(client, id),
  });
}

/** Deployment history for the repo (P10). */
export function useDeployments(id: string) {
  const client = useQueryClient();
  const wasRunning = useRef(false);
  return useQuery({
    queryKey: ["repos", id, "deployments"],
    queryFn: async () => {
      const list = await api.get<Deployment[]>(`/repos/${id}/deployments`);
      const running = list.some((item) => item.status === "running");
      // A deploy just finished: the repo's last-deploy status changed too.
      if (wasRunning.current && !running)
        void client.invalidateQueries({ queryKey: repoKeys.detail(id) });
      wasRunning.current = running;
      return list;
    },
    // Deploys run on the worker; poll quickly while one is in flight.
    refetchInterval: (query) =>
      query.state.data?.some((item) => item.status === "running")
        ? 3_000
        : 15_000,
  });
}

/** Reverses a deployment with the repo's rollbackCommand (P10). */
export function useRollbackRepo(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      deploymentId,
      input,
    }: {
      deploymentId: string;
      input: DeployInput;
    }) =>
      api.post<Repo>(
        `/repos/${id}/deployments/${deploymentId}/rollback`,
        input,
      ),
    onSuccess: () => invalidateDeploy(client, id),
  });
}

/** Creates a public read-only link to this repo's catalog (P4). */
export function useShareRepo(id: string) {
  return useMutation({
    mutationFn: () =>
      api.post<{ token: string; url: string }>(`/repos/${id}/share`),
  });
}

export type DeleteRepoResult = {
  deleted: string;
  runs: number;
  removedPaths: string[];
  githubRepoKept: boolean;
};

/** Admin only: removes the repo and all its data from Gantry. GitHub is left alone. */
export function useDeleteRepo(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<DeleteRepoResult>(`/repos/${id}`),
    onSuccess: () => {
      // Drop the deleted repo's cached pages before the list refetches.
      client.removeQueries({ queryKey: repoKeys.detail(id) });
      void client.invalidateQueries({ queryKey: repoKeys.all });
      void client.invalidateQueries({ queryKey: ["runs"] });
    },
  });
}

export type NewProjectInput = {
  name: string;
  description?: string;
  type?: "frontend" | "backend";
  visibility?: "private" | "public";
  local?: boolean;
};

/** Creates a repo (GitHub or a local folder); with a type it also opens a scaffold run. */
export function useCreateProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: NewProjectInput) =>
      api.post<{ repo: Repo; run: Run }>("/repos/new", input),
    onSuccess: () => client.invalidateQueries({ queryKey: repoKeys.all }),
  });
}
