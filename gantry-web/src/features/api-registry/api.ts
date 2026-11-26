import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type {
  ApiKind,
  ApiRegistryOverview,
  ApiSuggestion,
  ApiProvider,
  Endpoint,
} from "@/lib/types";

export const apiRegistryKeys = {
  overview: (repoId: string) => ["repos", repoId, "api-registry"] as const,
  suggestions: (repoId: string) =>
    ["repos", repoId, "api-registry", "suggestions"] as const,
};

export function useApiRegistry(repoId: string) {
  return useQuery({
    queryKey: apiRegistryKeys.overview(repoId),
    queryFn: () =>
      api.get<ApiRegistryOverview>(`/repos/${repoId}/api-registry`),
    refetchInterval: () => 5000,
  });
}

export function useApiSuggestions(repoId: string) {
  return useQuery({
    queryKey: apiRegistryKeys.suggestions(repoId),
    queryFn: () =>
      api.get<ApiSuggestion[]>(`/repos/${repoId}/api-registry/suggestions`),
    refetchInterval: () => 15000,
  });
}

export type ProviderInput = {
  name: string;
  slug?: string;
  auth?: string;
  owner?: string;
  docsUrl?: string;
  description?: string;
  actor: string;
};

export type EndpointClassificationInput = {
  kind: ApiKind;
  providerId?: string | null;
  notes?: string | null;
  actor: string;
};

function invalidate(repoId: string, client: ReturnType<typeof useQueryClient>) {
  void client.invalidateQueries({ queryKey: apiRegistryKeys.overview(repoId) });
  void client.invalidateQueries({
    queryKey: apiRegistryKeys.suggestions(repoId),
  });
  void client.invalidateQueries({ queryKey: ["repos", repoId, "activity"] });
  void client.invalidateQueries({ queryKey: ["repos", repoId, "modules"] });
}

export function useCreateApiProvider(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ProviderInput) =>
      api.post<ApiProvider>(`/repos/${repoId}/api-registry/providers`, input),
    onSuccess: () => invalidate(repoId, client),
  });
}

export function useUpdateApiProvider(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: ProviderInput & { id: string }) =>
      api.patch<ApiProvider>(`/api-registry/providers/${id}`, input),
    onSuccess: () => invalidate(repoId, client),
  });
}

export function useDeleteApiProvider(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, actor }: { id: string; actor: string }) =>
      api.delete<{ deleted: boolean }>(
        `/api-registry/providers/${id}?actor=${encodeURIComponent(actor)}`,
      ),
    onSuccess: () => invalidate(repoId, client),
  });
}

export function useClassifyEndpoint(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...input
    }: EndpointClassificationInput & { id: string }) =>
      api.patch<Endpoint>(`/api-registry/endpoints/${id}`, input),
    onSuccess: () => invalidate(repoId, client),
  });
}

export function useApplyApiSuggestions(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { endpointIds: string[]; actor: string }) =>
      api.post<{
        applied: {
          endpointId: string;
          kind: string;
          providerId: string | null;
        }[];
      }>(`/repos/${repoId}/api-registry/suggestions/apply`, input),
    onSuccess: () => invalidate(repoId, client),
  });
}
