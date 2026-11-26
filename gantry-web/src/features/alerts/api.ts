import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { Alert, AlertRule } from "@/lib/types";

export type AlertRuleInput = {
  name: string;
  trigger: string;
  severity: string;
  channels: string[];
  cooldownMinutes: number;
  enabled: boolean;
};

export const alertKeys = {
  rules: (repoId: string) => ["alerts", repoId, "rules"] as const,
  history: (repoId: string) => ["alerts", repoId, "history"] as const,
};

function invalidateAlerts(
  client: ReturnType<typeof useQueryClient>,
  repoId: string,
) {
  void client.invalidateQueries({ queryKey: alertKeys.rules(repoId) });
  void client.invalidateQueries({ queryKey: alertKeys.history(repoId) });
  void client.invalidateQueries({ queryKey: ["repos", repoId, "activity"] });
}

export function useAlertRules(repoId: string) {
  return useQuery({
    queryKey: alertKeys.rules(repoId),
    queryFn: () => api.get<AlertRule[]>(`/repos/${repoId}/alerts/rules`),
  });
}

export function useAlerts(repoId: string) {
  return useQuery({
    queryKey: alertKeys.history(repoId),
    queryFn: () => api.get<Alert[]>(`/repos/${repoId}/alerts`),
    refetchInterval: () => 5000,
  });
}

export function useCreateAlertRule(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AlertRuleInput) =>
      api.post<AlertRule>(`/repos/${repoId}/alerts/rules`, input),
    onSuccess: () => invalidateAlerts(client, repoId),
  });
}

export function useUpdateAlertRule(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: AlertRuleInput & { id: string }) =>
      api.patch<AlertRule>(`/repos/${repoId}/alerts/rules/${id}`, input),
    onSuccess: () => invalidateAlerts(client, repoId),
  });
}

export function useDeleteAlertRule(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ruleId: string) =>
      api.delete<{ deleted: boolean }>(
        `/repos/${repoId}/alerts/rules/${ruleId}`,
      ),
    onSuccess: () => invalidateAlerts(client, repoId),
  });
}

export function useResolveAlert(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (alertId: string) =>
      api.post<Alert>(`/repos/${repoId}/alerts/${alertId}/resolve`, {}),
    onSuccess: () => invalidateAlerts(client, repoId),
  });
}
