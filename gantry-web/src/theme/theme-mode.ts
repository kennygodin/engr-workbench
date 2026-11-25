import { useCallback, useSyncExternalStore } from "react";

type Mode = "light" | "dark";
const KEY = "gantry.theme-mode";

function current(): Mode {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

const listeners = new Set<() => void>();

export function useThemeMode() {
  const mode = useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, current);
  const toggle = useCallback(() => {
    const next: Mode = current() === "dark" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Storage unavailable: the choice lasts for this page only.
    }
    listeners.forEach((listener) => listener());
  }, []);
  return { mode, toggle };
}
