import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { AuditReport, Run } from "@/lib/types";

export const auditKeys = {
  all: (repoId: string) => ["audits", repoId] as const,
};

/** Latest audit scorecard for a repo, or null when none has run yet. */
export function useAudits(repoId: string) {
  return useQuery({
    queryKey: auditKeys.all(repoId),
    queryFn: () => api.get<AuditReport | null>(`/repos/${repoId}/audit`),
    refetchInterval: () => 5000,
  });
}

/** Starts a new audit run: the report exists right away and fills in when done. */
export function useStartAudit(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<AuditReport>(`/repos/${repoId}/audit`),
    onSuccess: () =>
      void client.invalidateQueries({ queryKey: auditKeys.all(repoId) }),
  });
}

/** Creates a change run for one row's recommendation; the pipeline takes it from there. */
export function useAssistAudit(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      api.post<Run>(`/repos/${repoId}/audit/assist`, { itemId }),
    onSuccess: () =>
      void client.invalidateQueries({ queryKey: auditKeys.all(repoId) }),
  });
}
