import type { ReactNode } from "react";
import { Link } from "react-router";
import { RiArrowRightSLine } from "@remixicon/react";

export type Crumb = { label: string; to?: string };

export function PageHeader({
  crumbs,
  title,
  description,
  meta,
  actions,
}: {
  crumbs?: Crumb[];
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 border-b px-6 pt-5 pb-4">
      {crumbs && crumbs.length > 0 && (
        <nav className="text-muted-foreground flex items-center gap-1 text-xs">
          {crumbs.map((crumb, index) => (
            <span
              key={`${crumb.label}-${index}`}
              className="flex items-center gap-1"
            >
              {index > 0 && <RiArrowRightSLine className="size-3.5" />}
              {crumb.to ? (
                <Link to={crumb.to} className="hover:text-foreground">
                  {crumb.label}
                </Link>
              ) : (
                <span className="text-foreground">{crumb.label}</span>
              )}
            </span>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="font-heading text-lg leading-tight font-semibold">
            {title}
          </h1>
          {description && (
            <p className="text-muted-foreground max-w-3xl text-xs">
              {description}
            </p>
          )}
          {meta && (
            <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              {meta}
            </div>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        )}
      </div>
    </div>
  );
}
