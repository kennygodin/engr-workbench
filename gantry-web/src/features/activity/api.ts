import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { ActivityEntry } from "@/lib/types";

export function useActivity(repoId: string) {
  return useQuery({
    queryKey: ["repos", repoId, "activity"],
    queryFn: () => api.get<ActivityEntry[]>(`/repos/${repoId}/activity`),
    refetchInterval: 5000,
  });
}
