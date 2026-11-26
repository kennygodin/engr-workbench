import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { AutonomyOverview } from "@/lib/types";

export const autonomyKeys = {
  overview: (repoId: string) => ["repos", repoId, "autonomy"] as const,
};

export function useAutonomyOverview(repoId: string) {
  return useQuery({
    queryKey: autonomyKeys.overview(repoId),
    queryFn: () => api.get<AutonomyOverview>(`/repos/${repoId}/autonomy`),
  });
}

export function useRefreshRecommendations(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post(`/repos/${repoId}/autonomy/refresh`),
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: autonomyKeys.overview(repoId),
      });
    },
  });
}

export function useConfigureAutoFix(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) =>
      api.patch<AutonomyOverview>(`/repos/${repoId}/autonomy`, { enabled }),
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: autonomyKeys.overview(repoId),
      });
      void client.invalidateQueries({ queryKey: ["repos", repoId] });
      void client.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}

export function useRecommendationAction(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      action,
      actor,
    }: {
      id: string;
      action: "accept" | "dismiss";
      actor: string;
    }) =>
      api.post(`/repos/${repoId}/autonomy/recommendations/${id}/${action}`, {
        actor,
      }),
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: autonomyKeys.overview(repoId),
      });
      void client.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}

export function useStartAutoFix(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, actor }: { id: string; actor: string }) =>
      api.post(`/repos/${repoId}/autonomy/recommendations/${id}/fix`, {
        actor,
      }),
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: autonomyKeys.overview(repoId),
      });
      void client.invalidateQueries({ queryKey: ["runs"] });
      void client.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}
