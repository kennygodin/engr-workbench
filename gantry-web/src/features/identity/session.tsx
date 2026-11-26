import { createContext, useContext, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { useLogout, useSession, type SessionUser } from "./api";

type SessionContextValue = {
  user: SessionUser | null;
  isPending: boolean;
  logout: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

/** Holds the signed-in user for the whole app; the server owns the actual identity. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const logout = useLogout();
  return (
    <SessionContext.Provider
      value={{
        user: session.data ?? null,
        isPending: session.isPending,
        logout: () => logout.mutate(),
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSessionContext() {
  const context = useContext(SessionContext);
  if (!context)
    throw new Error("useSessionContext must be used inside SessionProvider");
  return context;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, isPending } = useSessionContext();
  const location = useLocation();
  if (isPending)
    return <div className="text-muted-foreground p-8 text-xs">Signing in…</div>;
  if (!user)
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { user } = useSessionContext();
  if (user?.role !== "admin") return <Navigate to="/" replace />;
  return children;
}
