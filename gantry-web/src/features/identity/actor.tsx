import { createContext, useContext, useState, type ReactNode } from "react";

/** Auth-lite identities. One person can switch roles to exercise four-eyes approvals. */
export const ACTORS = [
  { name: "user", role: "maker" },
  { name: "checker", role: "checker" },
  { name: "admin", role: "admin" },
] as const;

type ActorContextValue = {
  actor: string;
  role: string;
  setActor: (name: string) => void;
};

const ActorContext = createContext<ActorContextValue | null>(null);
const STORAGE_KEY = "gantry.actor";

export function ActorProvider({ children }: { children: ReactNode }) {
  const [actor, setActorState] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) || "user";
    } catch {
      return "user";
    }
  });

  const setActor = (name: string) => {
    setActorState(name);
    try {
      localStorage.setItem(STORAGE_KEY, name);
    } catch {
      // Storage can be disabled; the selection still works for this session.
    }
  };

  const role = ACTORS.find((item) => item.name === actor)?.role ?? "maker";
  return (
    <ActorContext.Provider value={{ actor, role, setActor }}>
      {children}
    </ActorContext.Provider>
  );
}

export function useActor() {
  const context = useContext(ActorContext);
  if (!context) throw new Error("useActor must be used inside ActorProvider");
  return context;
}
