import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { sessionKey } from "@/features/identity/api";
import { SessionProvider } from "@/features/identity/session";
import { setUnauthorizedHandler } from "@/lib/api-client";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 10 * 1000, retry: 1 } },
});

export function AppProviders({ children }: { children: ReactNode }) {
  // An expired session: drop the user so RequireAuth sends the person to /login.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (queryClient.getQueryData(sessionKey)) {
        queryClient.setQueryData(sessionKey, null);
      }
    });
    return () => setUnauthorizedHandler(null);
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <TooltipProvider>
          {children}
          <Toaster position="bottom-right" />
        </TooltipProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}
