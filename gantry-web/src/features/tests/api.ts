import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type {
  RegressionDiff,
  TestSuiteOverview,
  TestSuiteRun,
} from "@/lib/types";

export const testKeys = {
  overview: (repoId: string) => ["repos", repoId, "tests"] as const,
};

export function useTestOverview(repoId: string) {
  return useQuery({
    queryKey: testKeys.overview(repoId),
    queryFn: () => api.get<TestSuiteOverview>(`/repos/${repoId}/tests`),
    refetchInterval: (query) => {
      const runs = query.state.data?.runs ?? [];
      return runs.some((run) => ["pending", "running"].includes(run.status))
        ? 3000
        : false;
    },
  });
}

export function useTestRun(repoId: string, runId: string | null) {
  return useQuery({
    queryKey: [...testKeys.overview(repoId), "run", runId] as const,
    queryFn: () =>
      api.get<{
        run: TestSuiteRun;
        diff: RegressionDiff;
      }>(`/repos/${repoId}/tests/${runId}`),
    enabled: Boolean(runId),
  });
}

export type TestScheduleInput = {
  enabled?: boolean;
  intervalMinutes?: number;
  command?: string | null;
};

export function useConfigureTestSchedule(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: TestScheduleInput) =>
      api.patch<TestSuiteOverview>(`/repos/${repoId}/tests/schedule`, input),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: testKeys.overview(repoId) });
      void client.invalidateQueries({ queryKey: ["repos", repoId] });
      void client.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}

export function useStartTestRun(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (actor: string) =>
      api.post(`/repos/${repoId}/tests/run`, { actor }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: testKeys.overview(repoId) });
      void client.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}

export function useAcceptTestBaseline(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      runId,
      actor,
      note,
    }: {
      runId: string;
      actor: string;
      note?: string;
    }) => api.post(`/repos/${repoId}/tests/${runId}/baseline`, { actor, note }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: testKeys.overview(repoId) });
      void client.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}
