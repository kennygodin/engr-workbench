import { useState } from "react";

import { RiPulseLine, RiRefreshLine } from "@remixicon/react";

import { OptionSelect } from "@/components/common/option-select";

import { EmptyState } from "@/components/common/empty-state";

import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";

import { Badge } from "@/components/ui/badge";

import type { ListChange, Module } from "@/lib/types";
import { useModuleVersions, useVersionDiff } from "../api";

/** Diff between two indexed snapshots, with no AI/network involved (P8). */
export function VersionsPanel({ module }: { module: Module }) {
  const versions = useModuleVersions(module.id);
  const [from, setFrom] = useState<number>();
  const [to, setTo] = useState<number>();
  const list = versions.data ?? [];
  const versionOptions = list.map((version) => ({
    value: String(version.version),
    label: `v${version.version}`,
  }));
  const fromVersion =
    from ?? (list.length > 1 ? list[list.length - 2].version : undefined);
  const toVersion =
    to ?? (list.length ? list[list.length - 1].version : undefined);
  const diff = useVersionDiff(module.id, fromVersion, toVersion);

  if (versions.isPending) return <LoadingBlock rows={4} />;
  if (versions.error) return <ErrorBlock error={versions.error} />;
  if (list.length < 2)
    return (
      <EmptyState
        icon={<RiPulseLine />}
        title="Only one version recorded"
        description="Rebuild this module to capture another snapshot, then compare them here."
      />
    );
  if (fromVersion === toVersion)
    return (
      <EmptyState
        icon={<RiRefreshLine />}
        title="Pick two different versions"
        description="Choose a different version from the first list to see what changed."
      />
    );

  const change = diff.data;
  const lists: { title: string; change: ListChange }[] = change
    ? [
        { title: "User stories", change: change.lists.userStories },
        {
          title: "Acceptance criteria",
          change: change.lists.acceptanceCriteria,
        },
        { title: "Features", change: change.lists.features },
        { title: "Endpoints", change: change.lists.endpoints },
        { title: "Paths", change: change.lists.paths },
        { title: "Test files", change: change.lists.testFiles },
      ]
    : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground text-2xs">Version</span>
        <OptionSelect
          size="sm"
          value={String(fromVersion)}
          options={versionOptions}
          onChange={(value) => setFrom(Number(value))}
        />
        <span className="text-muted-foreground text-2xs">to</span>
        <OptionSelect
          size="sm"
          value={String(toVersion)}
          options={versionOptions}
          onChange={(value) => setTo(Number(value))}
        />
        {change && (
          <Badge variant={change.changeCount ? "warning" : "default"}>
            {change.changeCount} changes
          </Badge>
        )}
        <span className="text-muted-foreground text-2xs ml-auto">
          Snapshots are captured on index and rebuild; inline edits stay on the
          current module.
        </span>
      </div>

      {diff.isPending && <LoadingBlock rows={3} />}
      {diff.error && <ErrorBlock error={diff.error} />}

      {change && (
        <div className="grid gap-3 md:grid-cols-2">
          {Object.entries(change.fields).map(([field, value]) => (
            <div key={field} className="border p-3 text-xs">
              <div className="mb-1 font-medium capitalize">{field}</div>
              <div className="text-muted-foreground">
                {value.before || "—"} <span className="mx-1">→</span>{" "}
                {value.after || "—"}
              </div>
            </div>
          ))}
          {lists.map((item) => (
            <ChangeList
              key={item.title}
              title={item.title}
              change={item.change}
            />
          ))}
          {change.changeCount === 0 && (
            <EmptyState
              icon={<RiRefreshLine />}
              title="No changes between these versions"
              description="The indexer captured the same catalog in both snapshots."
            />
          )}
        </div>
      )}
    </div>
  );
}

export function ChangeList({
  title,
  change,
}: {
  title: string;
  change: ListChange;
}) {
  if (!change.added.length && !change.removed.length) return null;
  return (
    <div className="border p-3">
      <div className="mb-2 text-xs font-medium">{title}</div>
      {change.added.map((item) => (
        <div key={`a-${item}`} className="text-2xs text-emerald-600">
          + {item}
        </div>
      ))}
      {change.removed.map((item) => (
        <div key={`r-${item}`} className="text-2xs text-red-600">
          − {item}
        </div>
      ))}
    </div>
  );
}
