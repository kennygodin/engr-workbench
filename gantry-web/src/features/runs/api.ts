import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useActor } from "@/features/identity/actor";
import { API_BASE, api } from "@/lib/api-client";
import { isActive } from "@/lib/run-status";
import type { Plan, Run, RunEvent } from "@/lib/types";

export const runKeys = {
  list: (filter: { repoId?: string; moduleId?: string } = {}) =>
    ["runs", filter] as const,
  detail: (id: string) => ["runs", "detail", id] as const,
};

export function useRuns(filter: { repoId?: string; moduleId?: string } = {}) {
  const params = new URLSearchParams(
    Object.entries(filter).filter(([, v]) => Boolean(v)) as [string, string][],
  );
  return useQuery({
    queryKey: runKeys.list(filter),
    queryFn: () => api.get<Run[]>(`/runs?${params.toString()}`),
    refetchInterval: (query) =>
      query.state.data?.some((run) => isActive(run.status)) ? 4000 : 15000,
  });
}

export function useRun(id: string) {
  return useQuery({
    queryKey: runKeys.detail(id),
    queryFn: () => api.get<Run>(`/runs/${id}`),
  });
}

/** Live log for a run. Status and step events also refresh the run itself. */
export function useRunEvents(runId: string) {
  const client = useQueryClient();
  const [state, setState] = useState<{ runId: string; events: RunEvent[] }>({
    runId,
    events: [],
  });
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const seen = new Set<string>();
    const source = new EventSource(`${API_BASE}/runs/${runId}/events`);
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.addEventListener("run-event", (message) => {
      const event = JSON.parse(
        (message as MessageEvent<string>).data,
      ) as RunEvent;
      if (seen.has(event.id)) return;
      seen.add(event.id);
      setState((current) =>
        current.runId === runId
          ? { runId, events: [...current.events, event] }
          : { runId, events: [event] },
      );
      if (event.type === "status" || event.type === "step") {
        void client.invalidateQueries({ queryKey: runKeys.detail(runId) });
        void client.invalidateQueries({ queryKey: ["runs"], exact: false });
        void client.invalidateQueries({ queryKey: ["repos"], exact: false });
      }
    });
    return () => source.close();
  }, [runId, client]);

  return { events: state.runId === runId ? state.events : [], connected };
}

function useRunAction<TBody = void>(runId: string, path: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: TBody) =>
      api.post<Run>(`/runs/${runId}/${path}`, body ?? {}),
    onSuccess: (run) => {
      client.setQueryData(runKeys.detail(runId), run);
      void client.invalidateQueries({ queryKey: ["runs"], exact: false });
    },
  });
}

function useRunPatch<TBody>(runId: string, path: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: TBody) => api.patch<Run>(`/runs/${runId}/${path}`, body),
    onSuccess: (run) => {
      client.setQueryData(runKeys.detail(runId), run);
      void client.invalidateQueries({ queryKey: ["runs"], exact: false });
      void client.invalidateQueries({ queryKey: ["repos"], exact: false });
    },
  });
}

/** In-place edits before approval (P17). */
export const useEditPlan = (id: string) =>
  useRunPatch<{ plan: Plan; actor?: string }>(id, "plan");
export const useEditDiff = (id: string) =>
  useRunPatch<{ diff: string; actor?: string }>(id, "diff");

export type FunctionUpdateInput = {
  moduleId: string;
  symbol: string;
  file?: string;
  currentBehavior?: string;
  desiredBehavior: string;
  criteria?: string[];
};

/** Structured "update a function" request (P17). */
export function useCreateFunctionRun() {
  const client = useQueryClient();
  const { actor } = useActor();
  return useMutation({
    mutationFn: (input: FunctionUpdateInput) =>
      api.post<Run>("/runs/function-update", { ...input, requestedBy: actor }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["runs"], exact: false });
      void client.invalidateQueries({ queryKey: ["repos"], exact: false });
    },
  });
}

export type ApprovalInput = {
  approvedBy: string;
  override?: boolean;
  reason?: string;
};

export const useApprovePlan = (id: string) =>
  useRunAction<ApprovalInput>(id, "plan/approve");
export const useRevisePlan = (id: string) =>
  useRunAction<{ feedback: string }>(id, "plan/revise");
export const useApproveChange = (id: string) =>
  useRunAction<ApprovalInput>(id, "change/approve");
export const useCancelRun = (id: string) => useRunAction(id, "cancel");
export const useRetryRun = (id: string) => useRunAction(id, "retry");

export type PreviewInput = { command?: string; port?: number };
export const useStartPreview = (id: string) =>
  useRunAction<PreviewInput>(id, "preview");

export function useStopPreview(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<Run>(`/runs/${id}/preview`),
    onSuccess: (run) => {
      client.setQueryData(runKeys.detail(id), run);
      void client.invalidateQueries({ queryKey: ["runs"], exact: false });
    },
  });
}

export function useCreateChangeRun() {
  const client = useQueryClient();
  const { actor } = useActor();
  return useMutation({
    mutationFn: (input: {
      repoId: string;
      moduleId?: string;
      prompt: string;
      baseBranch?: string;
    }) => api.post<Run>("/runs", { ...input, requestedBy: actor }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["runs"], exact: false }),
  });
}
