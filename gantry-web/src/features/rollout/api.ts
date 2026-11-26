import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { Repo, RolloutStatus } from "@/lib/types";

export const rolloutKeys = {
  status: (repoId: string) => ["repos", repoId, "rollout"] as const,
};

export function useRollout(repoId: string) {
  return useQuery({
    queryKey: rolloutKeys.status(repoId),
    queryFn: () => api.get<RolloutStatus>(`/repos/${repoId}/rollout`),
    refetchInterval: 15_000,
  });
}

export type RolloutPolicyInput = {
  actor: string;
  enabled?: boolean;
  environment?: string | null;
  healthGate?: boolean;
  autoRollback?: boolean;
  approvedBy?: string | null;
};

export function useUpdateRolloutPolicy(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: RolloutPolicyInput) =>
      api.patch<RolloutStatus>(`/repos/${repoId}/rollout/policy`, input),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: rolloutKeys.status(repoId) });
      void client.invalidateQueries({ queryKey: ["repos", repoId] });
      void client.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}

/** Records a PR merge; Gantry then deploys and checks health automatically. */
export function useMergeRun() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ runId, actor }: { runId: string; actor: string }) =>
      api.post<{ deployment: { id: string; status: string } }>(
        `/runs/${runId}/merge`,
        { actor },
      ),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["runs"] });
      void client.invalidateQueries({ queryKey: ["repos"] });
    },
  });
}

/** Manual health probe; a failure can trigger the P13 automatic rollback. */
export function useCheckHealth(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<Repo>(`/repos/${repoId}/health`, {}),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["repos", repoId] });
      void client.invalidateQueries({
        queryKey: ["repos", repoId, "deployments"],
      });
      void client.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
      void client.invalidateQueries({ queryKey: rolloutKeys.status(repoId) });
    },
  });
}
