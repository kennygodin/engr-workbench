import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type {
  CatalogItem,
  Endpoint,
  Feature,
  Module,
  ModuleVersion,
  Run,
  TestCase,
  TestResult,
  VersionDiff,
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

/** Inline edit of a module's own stories / acceptance criteria (P8). */
export function useUpdateModule(repoId: string, moduleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      userStories?: string[];
      acceptanceCriteria?: string[];
      actor?: string;
    }) => api.patch<Module>(`/modules/${moduleId}`, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["modules", moduleId] });
      void queryClient.invalidateQueries({
        queryKey: ["repos", repoId, "activity"],
      });
    },
  });
}

/** First-class story/criterion rows and their CRUD (P17). */
export type CatalogItemKind = "story" | "criterion";

const itemPath = (kind: CatalogItemKind) =>
  kind === "story" ? "stories" : "criteria";

function invalidateCatalogItems(
  client: ReturnType<typeof useQueryClient>,
  repoId: string,
  moduleId: string,
) {
  void client.invalidateQueries({ queryKey: ["modules", moduleId] });
  void client.invalidateQueries({ queryKey: ["repos", repoId, "activity"] });
}

export function useCatalogItems(moduleId: string, kind: CatalogItemKind) {
  return useQuery({
    queryKey: ["modules", moduleId, itemPath(kind)],
    queryFn: () =>
      api.get<CatalogItem[]>(`/modules/${moduleId}/${itemPath(kind)}`),
  });
}

export function useCatalogItemMutations(
  repoId: string,
  moduleId: string,
  kind: CatalogItemKind,
) {
  const client = useQueryClient();
  const invalidate = () => invalidateCatalogItems(client, repoId, moduleId);
  const path = `/${itemPath(kind)}`;
  return {
    create: useMutation({
      mutationFn: (input: { text: string; actor?: string }) =>
        api.post<CatalogItem>(`/modules/${moduleId}${path}`, input),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: (input: {
        id: string;
        text: string;
        position?: number;
        actor?: string;
      }) => {
        const { id, ...body } = input;
        return api.patch<CatalogItem>(`${path}/${id}`, body);
      },
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (input: { id: string; actor?: string }) =>
        api.delete<CatalogItem>(
          `${path}/${input.id}?actor=${encodeURIComponent(input.actor ?? "user")}`,
        ),
      onSuccess: invalidate,
    }),
  };
}

/** All indexed snapshots for a module, oldest first (P8). */
export function useModuleVersions(moduleId: string) {
  return useQuery({
    queryKey: ["modules", moduleId, "versions"],
    queryFn: () => api.get<ModuleVersion[]>(`/modules/${moduleId}/versions`),
  });
}

/** Read-only diff between two indexed versions (P8). */
export function useVersionDiff(moduleId: string, from?: number, to?: number) {
  return useQuery({
    queryKey: ["modules", moduleId, "versions", "diff", from, to],
    queryFn: () =>
      api.get<VersionDiff>(
        `/modules/${moduleId}/versions/diff?from=${from}&to=${to}`,
      ),
    enabled: from !== undefined && to !== undefined && from !== to,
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

/** Reads the module's test files and lists their cases. Free: no model is used. */
export function useScanTestCases(moduleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post<{ total: number; added: number; removed: number }>(
        `/modules/${moduleId}/test-cases/scan`,
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["modules", moduleId] }),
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
