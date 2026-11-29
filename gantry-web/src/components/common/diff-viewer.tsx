import { Button } from "@/components/ui/button";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";

type DiffLine = {
  kind: "add" | "del" | "ctx" | "hunk";
  text: string;
  oldNo?: number;
  newNo?: number;
};
type DiffFile = {
  path: string;
  additions: number;
  deletions: number;
  lines: DiffLine[];
};

/** Parses `git diff` output into files with numbered lines. */
export function parseDiff(patch: string): DiffFile[] {
  const files: DiffFile[] = [];
  let file: DiffFile | null = null;
  let oldNo = 0;
  let newNo = 0;
  for (const raw of patch.split("\n")) {
    if (raw.startsWith("diff --git")) {
      const match = /diff --git a\/(.+) b\/(.+)/.exec(raw);
      file = { path: match?.[2] ?? raw, additions: 0, deletions: 0, lines: [] };
      files.push(file);
      continue;
    }
    if (!file) continue;
    if (raw.startsWith("@@")) {
      const match = /@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(raw);
      oldNo = Number(match?.[1] ?? 0);
      newNo = Number(match?.[2] ?? 0);
      file.lines.push({ kind: "hunk", text: raw });
    } else if (
      raw.startsWith("+++") ||
      raw.startsWith("---") ||
      raw.startsWith("index ") ||
      raw.startsWith("new file") ||
      raw.startsWith("deleted file") ||
      raw.startsWith("similarity") ||
      raw.startsWith("rename ")
    ) {
      continue;
    } else if (raw.startsWith("+")) {
      file.additions++;
      file.lines.push({ kind: "add", text: raw.slice(1), newNo: newNo++ });
    } else if (raw.startsWith("-")) {
      file.deletions++;
      file.lines.push({ kind: "del", text: raw.slice(1), oldNo: oldNo++ });
    } else if (raw.startsWith(" ")) {
      file.lines.push({
        kind: "ctx",
        text: raw.slice(1),
        oldNo: oldNo++,
        newNo: newNo++,
      });
    }
  }
  return files;
}

const LINE_CLASS: Record<DiffLine["kind"], string> = {
  add: "bg-status-success/60",
  del: "bg-status-danger/60",
  ctx: "",
  hunk: "bg-status-info/40 text-status-info-foreground",
};

export function DiffViewer({ patch }: { patch: string }) {
  const files = useMemo(() => parseDiff(patch), [patch]);
  const [selected, setSelected] = useState(0);
  const file = files[Math.min(selected, files.length - 1)];
  const totals = files.reduce(
    (sum, f) => ({ add: sum.add + f.additions, del: sum.del + f.deletions }),
    { add: 0, del: 0 },
  );

  if (!file)
    return <p className="text-muted-foreground text-xs">No changes.</p>;

  return (
    <div className="grid min-h-0 grid-cols-[240px_1fr] border">
      <div className="flex min-h-0 flex-col border-r">
        <div className="text-muted-foreground border-b px-3 py-2 text-xs">
          {files.length} files ·{" "}
          <span className="text-status-success-foreground">+{totals.add}</span>{" "}
          <span className="text-status-danger-foreground">−{totals.del}</span>
        </div>
        <div className="code-scroll min-h-0 overflow-auto">
          {files.map((f, index) => (
            <Button
              key={f.path}
              type="button"
              variant="ghost"
              onClick={() => setSelected(index)}
              className={cn(
                "h-auto w-full justify-between gap-2 px-3 py-1.5 text-left font-mono",
                index === selected && "bg-muted text-foreground",
              )}
            >
              <span className="truncate" title={f.path}>
                {f.path.split("/").pop()}
              </span>
              <span className="shrink-0 tabular-nums">
                <span className="text-status-success-foreground">
                  +{f.additions}
                </span>{" "}
                <span className="text-status-danger-foreground">
                  −{f.deletions}
                </span>
              </span>
            </Button>
          ))}
        </div>
      </div>
      <div className="flex min-h-0 min-w-0 flex-col">
        <div className="text-muted-foreground text-2xs border-b px-3 py-2 font-mono">
          {file.path}
        </div>
        <div className="code-scroll text-2xs min-h-0 overflow-auto font-mono leading-5">
          <table className="w-full border-collapse">
            <tbody>
              {file.lines.map((line, index) => (
                <tr key={index} className={LINE_CLASS[line.kind]}>
                  <td className="text-muted-foreground/60 w-10 px-2 text-right select-none">
                    {line.oldNo ?? ""}
                  </td>
                  <td className="text-muted-foreground/60 w-10 px-2 text-right select-none">
                    {line.newNo ?? ""}
                  </td>
                  <td className="text-muted-foreground w-4 text-center select-none">
                    {line.kind === "add" ? "+" : line.kind === "del" ? "−" : ""}
                  </td>
                  <td className="pr-4 whitespace-pre">{line.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
