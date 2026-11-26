import {
  RiDashboardLine,
  RiGitRepositoryLine,
  RiInboxLine,
  RiMoonLine,
  RiPulseLine,
  RiSunLine,
  RiUserLine,
} from "@remixicon/react";
import { Link, NavLink, Outlet } from "react-router";
import { Button } from "@/components/ui/button";
import { useSessionContext } from "@/features/identity/session";
import { useRuns } from "@/features/runs/api";
import { isActive, isWaiting } from "@/lib/run-status";
import { cn } from "@/lib/utils";
import { useThemeMode } from "@/theme/theme-mode";

function GantryMark() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
      <rect width="32" height="32" className="fill-primary" />
      <path
        d="M7 9h18v3H7zM9 12h3v12H9zM20 12h3v12h-3zM13 15h6v2h-6z"
        className="fill-primary-foreground"
      />
    </svg>
  );
}

function NavItem({
  to,
  icon: Icon,
  label,
  count,
  end,
}: {
  to: string;
  icon: typeof RiDashboardLine;
  label: string;
  count?: number;
  end?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive: active }) =>
        cn(
          "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground flex h-8 items-center gap-2.5 px-2.5 text-xs font-medium",
          active && "bg-sidebar-accent text-sidebar-foreground",
        )
      }
    >
      <Icon className="size-4" />
      <span className="flex-1">{label}</span>
      {count ? (
        <span className="bg-status-warning text-status-warning-foreground px-1.5 text-[10px] font-semibold tabular-nums">
          {count}
        </span>
      ) : null}
    </NavLink>
  );
}

export function AppShell() {
  const runs = useRuns();
  const waiting = runs.data?.filter((run) => isWaiting(run.status)).length ?? 0;
  const running = runs.data?.filter((run) => isActive(run.status)).length ?? 0;
  const { mode, toggle } = useThemeMode();
  const { user, logout } = useSessionContext();

  return (
    <div className="bg-background grid h-svh grid-cols-[220px_1fr]">
      <aside className="bg-sidebar flex min-h-0 flex-col border-r">
        <Link to="/" className="flex h-12 items-center gap-2.5 border-b px-4">
          <GantryMark />
          <span className="font-heading text-sm font-semibold tracking-tight">
            Gantry
          </span>
        </Link>
        <div className="border-b px-4 py-3">
          <div className="text-muted-foreground text-[10px] font-medium tracking-wider uppercase">
            Workspace
          </div>
          <div className="mt-0.5 text-xs font-medium">WayaBank Engineering</div>
        </div>
        <nav className="flex flex-col gap-0.5 p-2">
          <NavItem to="/" icon={RiDashboardLine} label="Overview" end />
          <NavItem
            to="/repos"
            icon={RiGitRepositoryLine}
            label="Repositories"
          />
          <NavItem to="/runs" icon={RiPulseLine} label="Runs" />
          <NavItem
            to="/approvals"
            icon={RiInboxLine}
            label="Approvals"
            count={waiting}
          />
          {user?.role === "admin" && (
            <NavItem to="/users" icon={RiUserLine} label="Users" />
          )}
        </nav>
        <div className="text-muted-foreground mt-auto border-t p-3 text-[11px]">
          Agents: Claude · maker/checker on
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-col">
        <header className="flex h-12 shrink-0 items-center justify-end gap-3 border-b px-6">
          {running > 0 && (
            <Link
              to="/runs"
              className="text-muted-foreground hover:text-foreground flex items-center gap-2 text-xs"
            >
              <span className="relative inline-flex size-2">
                <span className="bg-primary absolute inline-flex size-full animate-ping opacity-60 motion-reduce:animate-none" />
                <span className="bg-primary relative inline-flex size-2" />
              </span>
              {running} running
            </Link>
          )}
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
            Signed in as{" "}
            <strong className="text-foreground">{user?.name}</strong>
            <span className="border-border rounded border px-1.5 py-0.5 text-[10px]">
              {user?.role}
            </span>
          </span>
          <Button variant="ghost" size="sm" onClick={logout}>
            Sign out
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggle}
            aria-label="Toggle theme"
          >
            {mode === "dark" ? <RiSunLine /> : <RiMoonLine />}
          </Button>
        </header>
        <main className="min-h-0 flex-1 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
