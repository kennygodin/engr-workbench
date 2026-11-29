import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";

export const sessionKey = ["session"] as const;

export type SessionUser = {
  id: string;
  name: string;
  role: string;
};

export type AuthConfig = {
  demoMode: boolean;
  /** Optional: approvers must differ from the requester and hold the right role. */
  requireFourEyes: boolean;
};

export type UserRow = {
  id: string;
  name: string;
  role: string;
  createdAt: string;
};

export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: () => api.get<SessionUser>("/auth/me"),
    retry: false,
  });
}

export function useAuthConfig() {
  return useQuery({
    queryKey: ["auth-config"],
    queryFn: () => api.get<AuthConfig>("/auth/config"),
    staleTime: Infinity,
  });
}

export function useUsers() {
  return useQuery({
    queryKey: ["auth", "users"],
    queryFn: () => api.get<UserRow[]>("/auth/users"),
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { username: string; password: string }) =>
      api.post<SessionUser>("/auth/login", input),
    onSuccess: (user) => {
      queryClient.setQueryData(sessionKey, user);
      queryClient.invalidateQueries();
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ ok: true }>("/auth/logout"),
    // clear() drops the cache without telling mounted components, so the header kept
    // the old user. A full load of /login starts clean for the next person.
    onSettled: () => {
      queryClient.clear();
      window.location.assign("/login");
    },
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; password: string; role: string }) =>
      api.post<UserRow>("/auth/users", input),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["auth", "users"] }),
  });
}
