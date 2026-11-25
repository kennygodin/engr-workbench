import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { Run, SecurityReport } from "@/lib/types";

export const securityKeys = {
  all: (repoId: string) => ["security", repoId] as const,
};

/** Latest static security scan for a repo, or null when none has run yet. */
export function useSecurity(repoId: string) {
  return useQuery({
    queryKey: securityKeys.all(repoId),
    queryFn: () => api.get<SecurityReport | null>(`/repos/${repoId}/security`),
    refetchInterval: () => 5000,
  });
}

/** Starts a new scan: the report exists right away and fills in when done. */
export function useStartSecurityScan(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<SecurityReport>(`/repos/${repoId}/security`),
    onSuccess: () =>
      void client.invalidateQueries({ queryKey: securityKeys.all(repoId) }),
  });
}

/** Creates a change run for one finding; the pipeline takes it from there. */
export function useAssistSecurity(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (findingId: string) =>
      api.post<Run>(`/repos/${repoId}/security/assist`, { findingId }),
    onSuccess: () =>
      void client.invalidateQueries({ queryKey: securityKeys.all(repoId) }),
  });
}
