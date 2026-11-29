import { useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";

import type { Repo } from "@/lib/types";
import { useUpdateRunConfig, type RunConfig } from "../api";

export function RunConfigForm({ repo }: { repo: Repo }) {
  const update = useUpdateRunConfig(repo.id);
  const [config, setConfig] = useState<RunConfig>({
    installCommand: repo.installCommand,
    buildCommand: repo.buildCommand,
    testCommand: repo.testCommand,
    deployCommand: repo.deployCommand,
    deployEnvironment: repo.deployEnvironment,
    rollbackCommand: repo.rollbackCommand,
    previewCommand: repo.previewCommand,
    previewPort: repo.previewPort,
    runtimeCheckUrl: repo.runtimeCheckUrl,
    runtimeCheckEnabled: repo.runtimeCheckEnabled,
  });
  const field = (
    key: Exclude<keyof RunConfig, "previewPort" | "runtimeCheckEnabled">,
    label: string,
    hint: string,
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={key}>{label}</Label>
      <Input
        id={key}
        className="font-mono"
        value={config[key] ?? ""}
        placeholder="Not set"
        onChange={(event) =>
          setConfig({ ...config, [key]: event.target.value || null })
        }
      />
      <span className="text-muted-foreground text-2xs">{hint}</span>
    </div>
  );

  return (
    <form
      className="flex max-w-xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate(config, {
          onSuccess: () => toast.success("Run config saved"),
          onError: (error) => toast.error(error.message),
        });
      }}
    >
      <p className="text-muted-foreground text-xs">
        Detected by the indexer. Gantry runs these in each change's worktree to
        verify it before you review.
      </p>
      {field("installCommand", "Install", "Runs first, e.g. bun install")}
      {field("buildCommand", "Build", "Used when there is no test command")}
      {field(
        "testCommand",
        "Test",
        "Must exit 0 for a change to pass verification",
      )}
      {field(
        "deployCommand",
        "Deploy command",
        "Runs after the PR is opened, e.g. gh api repos/:owner/:repo/deployments",
      )}
      {field(
        "deployEnvironment",
        "Deploy environment",
        "e.g. production or staging, recorded with the deploy",
      )}
      {field(
        "rollbackCommand",
        "Rollback command",
        "Reverses a deploy; $GANTRY_SHA is the target, $GANTRY_PREVIOUS_SHA the current commit",
      )}
      {field(
        "previewCommand",
        "Preview command",
        "Serves a change worktree, e.g. npm run dev -- --host 0.0.0.0; $PORT is set",
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="previewPort">Preview port</Label>
        <Input
          id="previewPort"
          className="font-mono"
          value={config.previewPort ?? ""}
          placeholder="Auto"
          onChange={(event) =>
            setConfig({
              ...config,
              previewPort: event.target.value
                ? Number(event.target.value)
                : null,
            })
          }
        />
        <span className="text-muted-foreground text-2xs">
          Optional fixed port; leave blank to pick a free one
        </span>
      </div>
      {field(
        "runtimeCheckUrl",
        "Runtime check URL",
        "Checked live; defaults to healthCheckUrl when blank",
      )}
      <div className="flex items-center gap-2">
        <Checkbox
          id="runtimeCheckEnabled"

          checked={config.runtimeCheckEnabled}
          onCheckedChange={(checked) =>
            setConfig({ ...config, runtimeCheckEnabled: checked })
          }
        />
        <Label htmlFor="runtimeCheckEnabled">
          Enable scheduled runtime checks
        </Label>
      </div>
      <div>
        <Button type="submit" disabled={update.isPending}>
          {update.isPending && <Spinner />}
          Save
        </Button>
      </div>
    </form>
  );
}
