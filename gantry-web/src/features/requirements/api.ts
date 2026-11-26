import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type {
  Document,
  Requirement,
  RequirementsOverview,
  Run,
} from "@/lib/types";

export const requirementKeys = {
  overview: (repoId: string) => ["repos", repoId, "requirements"] as const,
};

export function useRequirementsOverview(repoId: string) {
  return useQuery({
    queryKey: requirementKeys.overview(repoId),
    queryFn: () =>
      api.get<RequirementsOverview>(`/repos/${repoId}/requirements`),
    refetchInterval: () => 5000,
  });
}

export type RequirementInput = {
  title: string;
  body: string;
  key?: string;
  moduleId?: string;
  story?: string;
  acceptanceCriteria?: string[];
  status?: string;
  actor: string;
};

export type DocumentInput = {
  title: string;
  content: string;
  kind?: string;
  moduleId?: string;
  requirementId?: string;
  actor: string;
};

function invalidateRequirements(
  repoId: string,
  client: ReturnType<typeof useQueryClient>,
) {
  void client.invalidateQueries({ queryKey: requirementKeys.overview(repoId) });
  void client.invalidateQueries({ queryKey: ["repos", repoId, "activity"] });
}

export function useCreateRequirement(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: RequirementInput) =>
      api.post<Requirement>(`/repos/${repoId}/requirements`, input),
    onSuccess: () => invalidateRequirements(repoId, client),
  });
}

export function useUpdateRequirement(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: RequirementInput & { id: string }) =>
      api.patch<Requirement>(`/requirements/${id}`, input),
    onSuccess: () => invalidateRequirements(repoId, client),
  });
}

export function useDeleteRequirement(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, actor }: { id: string; actor: string }) =>
      api.delete<{ deleted: boolean }>(
        `/requirements/${id}?actor=${encodeURIComponent(actor)}`,
      ),
    onSuccess: () => invalidateRequirements(repoId, client),
  });
}

export function useCreateDocument(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: DocumentInput) =>
      api.post<Document>(`/repos/${repoId}/documents`, input),
    onSuccess: () => invalidateRequirements(repoId, client),
  });
}

export function useUpdateDocument(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: DocumentInput & { id: string }) =>
      api.patch<Document>(`/documents/${id}`, input),
    onSuccess: () => invalidateRequirements(repoId, client),
  });
}

export function useDeleteDocument(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, actor }: { id: string; actor: string }) =>
      api.delete<{ deleted: boolean }>(
        `/documents/${id}?actor=${encodeURIComponent(actor)}`,
      ),
    onSuccess: () => invalidateRequirements(repoId, client),
  });
}

export type GenerateInput = {
  mode?: "requirements" | "documentation";
  moduleId?: string;
  requirementId?: string;
  actor: string;
};

function useGenerate(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: GenerateInput) =>
      api.post<Run>(`/repos/${repoId}/requirements/generate`, input),
    onSuccess: () => {
      invalidateRequirements(repoId, client);
      void client.invalidateQueries({ queryKey: ["runs"] });
    },
  });
}

/** Starts a read-only generation run; the caller navigates to its live log. */
export function useGenerateRequirements(repoId: string) {
  return useGenerate(repoId);
}

export function useGenerateDocuments(repoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: GenerateInput) =>
      api.post<Run>(`/repos/${repoId}/documents/generate`, input),
    onSuccess: () => {
      invalidateRequirements(repoId, client);
      void client.invalidateQueries({ queryKey: ["runs"] });
    },
  });
}
