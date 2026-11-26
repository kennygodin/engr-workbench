import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type {
  Run,
  SecurityFinding,
  SecurityGateStatus,
  SecurityReport,
} from "@/lib/types";

export const securityKeys = {
  all: (repoId: string) => ["security", repoId] as const,
  gate: (repoId: string) => ["security", repoId, "gate"] as const,
  runtime: (repoId: string) => ["security", repoId, "runtime"] as const,
};

/** Latest static security scan for a repo, or null when none has run yet. */
export function useSecurity(repoId: string) {
  return useQuery({
    queryKey: securityKeys.all(repoId),
    queryFn: () => api.get<SecurityReport | null>(`/repos/${repoId}/security`),
    refetchInterval: () => 5000,
  });
}

/** Latest runtime check for a repo, or null when none has run yet (P12). */
export function useRuntimeSecurity(repoId: string) {
  return useQuery({
    queryKey: securityKeys.runtime(repoId),
    queryFn: () =>
      api.get<SecurityReport | null>(`/repos/${repoId}/security/runtime`),
    refetchInterval: () => 5000,
  });
}

/** Deployment gate state, refreshed while a scan is running. */
export function useSecurityGate(repoId: string) {
  return useQuery({
    queryKey: securityKeys.gate(repoId),
    queryFn: () =>
      api.get<SecurityGateStatus>(`/repos/${repoId}/security/gate`),
    refetchInterval: () => 5000,
  });
}

/** Starts a new scan: the report exists right away and fills in when done. */
export function useStartSecurityScan(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<SecurityReport>(`/repos/${repoId}/security`),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: securityKeys.all(repoId) });
      void client.invalidateQueries({ queryKey: securityKeys.gate(repoId) });
    },
  });
}

/** Starts an on-demand live check; the report fills in when the worker finishes. */
export function useStartRuntimeCheck(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (targetUrl?: string) =>
      api.post<SecurityReport>(`/repos/${repoId}/security/runtime`, {
        targetUrl,
      }),
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: securityKeys.runtime(repoId),
      });
      void client.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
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

/** Dismiss a false positive or restore it after review. */
export function useIgnoreSecurityFinding(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      findingId,
      ignored,
    }: {
      findingId: string;
      ignored: boolean;
    }) =>
      api.patch<SecurityFinding>(
        `/repos/${repoId}/security/findings/${findingId}/ignore`,
        { ignored },
      ),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: securityKeys.all(repoId) });
      void client.invalidateQueries({ queryKey: securityKeys.runtime(repoId) });
      void client.invalidateQueries({ queryKey: securityKeys.gate(repoId) });
      void client.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}
