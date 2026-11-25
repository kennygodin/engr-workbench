import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type {
  Endpoint,
  Feature,
  Module,
  Run,
  TestCase,
  TestResult,
} from "@/lib/types";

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

type EntityInput = { id: string; actor?: string };

function useCatalogMutation<TResult, TVars extends EntityInput>(
  path: (vars: TVars) => string,
  moduleId: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: TVars) => {
      const { id, ...body } = vars;
      return api.patch<TResult>(path(vars), body);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["modules", moduleId] });
      void queryClient.invalidateQueries({ queryKey: ["repos"] });
    },
  });
}

export function useUpdateFeature(moduleId: string) {
  return useCatalogMutation<Feature, EntityInput & Partial<Feature>>(
    ({ id }) => `/features/${id}`,
    moduleId,
  );
}

export function useUpdateEndpoint(moduleId: string) {
  return useCatalogMutation<Endpoint, EntityInput & Partial<Endpoint>>(
    ({ id }) => `/endpoints/${id}`,
    moduleId,
  );
}

export function useUpdateTestCase(moduleId: string) {
  return useCatalogMutation<TestCase, EntityInput & Partial<TestCase>>(
    ({ id }) => `/test-cases/${id}`,
    moduleId,
  );
}

export function useCreateTestCase(repoId: string, moduleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      name: string;
      description: string;
      actor?: string;
    }) => api.post<TestCase>("/test-cases", { ...input, moduleId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["modules", moduleId] });
      void queryClient.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}

export function useDeleteTestCase(repoId: string, moduleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<TestCase>(`/test-cases/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["modules", moduleId] });
      void queryClient.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}

export function useRecordTestResult(repoId: string, moduleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: string;
      status: string;
      output?: string;
      actor?: string;
    }) =>
      api.post<TestResult>(`/test-cases/${input.id}/results`, {
        status: input.status,
        output: input.output,
        actor: input.actor,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["modules", moduleId] });
      void queryClient.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}

function useRebuild(repoId: string, path: (id: string) => string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, actor }: { id: string; actor?: string }) =>
      api.post<Run>(path(id), { actor }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["repos", repoId, "runs"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}

/** Rebuild one module from the code, leaving other modules untouched (P6). */
export function useRebuildModule(repoId: string) {
  return useRebuild(repoId, (id) => `/modules/${id}/rebuild`);
}

/** Rebuild one feature from the code (P6). */
export function useRebuildFeature(repoId: string) {
  return useRebuild(repoId, (id) => `/features/${id}/rebuild`);
}
