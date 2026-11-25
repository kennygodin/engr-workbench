import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { Module } from "@/lib/types";

export function useModules(repoId: string) {
  return useQuery({
    queryKey: ["repos", repoId, "modules"],
    queryFn: () => api.get<Module[]>(`/repos/${repoId}/modules`),
  });
}

export function useModule(id: string) {
  return useQuery({
    queryKey: ["modules", id],
    queryFn: () => api.get<Module>(`/modules/${id}`),
  });
}
