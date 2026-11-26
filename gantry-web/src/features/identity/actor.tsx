import { useSessionContext } from "./session";

/**
 * Compatibility hook: call sites used to send a header-selected actor. The name
 * now comes from the signed-in session; the API also rewrites it server-side.
 */
export function useActor() {
  const { user } = useSessionContext();
  return {
    actor: user?.name ?? "user",
    role: user?.role ?? "maker",
  };
}
