import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ACTORS, useActor } from "@/features/identity/actor";
import { useDeployments } from "@/features/repos/api";
import { timeAgo } from "@/lib/format";
import type { Repo } from "@/lib/types";
import {
  useCheckHealth,
  useRollout,
  useUpdateRolloutPolicy,
  type RolloutPolicyInput,
} from "../api";

const APPROVERS = ACTORS.filter((actor) => actor.role !== "maker");

function draftFrom(repo: Repo): RolloutPolicyInput {
  return {
    actor: "",
    enabled: repo.autoDeployEnabled,
    environment: repo.autoDeployEnvironment ?? "",
    healthGate: repo.rolloutHealthGate,
    autoRollback: repo.autoRollbackEnabled,
    approvedBy: repo.autoDeployApprovedBy ?? "",
  };
}

/** Configure and inspect automated rollouts for one repo (P13). */
export function RolloutPanel({ repo }: { repo: Repo }) {
  const status = useRollout(repo.id);
  const save = useUpdateRolloutPolicy(repo.id);
  const check = useCheckHealth(repo.id);
  const deployments = useDeployments(repo.id);
  const { actor } = useActor();
  const [draft, setDraft] = useState<RolloutPolicyInput>(() => draftFrom(repo));

  if (status.isPending) return <LoadingBlock rows={4} />;
  if (status.error) return <ErrorBlock error={status.error} />;
  const current = status.data;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(
      { ...draft, actor, approvedBy: draft.approvedBy || null },
      {
        onSuccess: () => toast.success("Rollout policy saved"),
        onError: (error) => toast.error(error.message),
      },
    );
  };

  const healthBadge =
    repo.lastHealthStatus === "ok" ? (
      <Badge variant="success">green</Badge>
    ) : repo.lastHealthStatus === "fail" ? (
      <Badge variant="danger">failed</Badge>
    ) : (
      <Badge variant="neutral">not checked</Badge>
    );

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Automated rollout policy</CardTitle>
          <CardDescription>
            Once a green run&apos;s PR is recorded as merged, Gantry deploys to
            the chosen environment. The recorded checker/admin approver must be
            a different person from the maker, and the security and health gates
            must be open. A failed health check can reverse the last deploy.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={current.enabled ? "success" : "neutral"}>
              {current.enabled ? "auto rollout on" : "auto rollout off"}
            </Badge>
            <Badge
              variant={
                current.gateStatus.allowed === false ? "danger" : "success"
              }
            >
              security gate{" "}
              {current.gateStatus.allowed === false ? "blocked" : "open"}
            </Badge>
            <Badge variant={current.ready ? "success" : "warning"}>
              {current.ready ? "ready" : "blocked"}
            </Badge>
            <span className="text-muted-foreground text-xs">
              Health {healthBadge}
              {repo.lastHealthAt
                ? ` · checked ${timeAgo(repo.lastHealthAt)}`
                : ""}
            </span>
          </div>
          {current.blockers.length > 0 && (
            <ul className="text-muted-foreground list-disc pl-5 text-xs">
              {current.blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          )}

          <form onSubmit={submit} className="grid gap-3 md:grid-cols-2">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={Boolean(draft.enabled)}
                onChange={(event) =>
                  setDraft({ ...draft, enabled: event.target.checked })
                }
              />
              Auto-deploy after a merged PR
            </label>
            <div className="flex flex-col gap-1">
              <Label htmlFor="rollout-environment">Rollout environment</Label>
              <Input
                id="rollout-environment"
                placeholder="production (defaults to deploy environment)"
                value={draft.environment ?? ""}
                onChange={(event) =>
                  setDraft({ ...draft, environment: event.target.value })
                }
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="rollout-approver">Recorded approver</Label>
              <select
                id="rollout-approver"
                className="border-border bg-background h-8 border px-2 text-xs"
                value={draft.approvedBy ?? ""}
                onChange={(event) =>
                  setDraft({ ...draft, approvedBy: event.target.value })
                }
              >
                <option value="">none</option>
                {APPROVERS.map((option) => (
                  <option key={option.name} value={option.name}>
                    {option.name} ({option.role})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col justify-center gap-2 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(draft.healthGate)}
                  onChange={(event) =>
                    setDraft({ ...draft, healthGate: event.target.checked })
                  }
                />
                Require green health before deploy
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(draft.autoRollback)}
                  onChange={(event) =>
                    setDraft({ ...draft, autoRollback: event.target.checked })
                  }
                />
                Roll back automatically when health fails
              </label>
            </div>
            <div className="flex items-end gap-2 md:col-span-2">
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? <Spinner /> : null}
                Save policy
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={
                  check.isPending ||
                  (!repo.healthCheckUrl && !repo.healthCheckCommand)
                }
                onClick={() =>
                  check.mutate(undefined, {
                    onSuccess: () => toast.success("Health check completed"),
                    onError: (error) => toast.error(error.message),
                  })
                }
              >
                {check.isPending ? <Spinner /> : null}
                Run health check
              </Button>
              <span className="text-muted-foreground text-[11px]">
                Uses the repo&apos;s configured URL or command.
              </span>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Rollout history</CardTitle>
          <CardDescription>
            Automated deploys and rollbacks are recorded in the same P10
            deployment history as manual actions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {deployments.data && deployments.data.length > 0 ? (
            <div className="border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Kind</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Environment</TableHead>
                    <TableHead>SHA</TableHead>
                    <TableHead>Actor / approver</TableHead>
                    <TableHead>When</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {deployments.data.slice(0, 10).map((deployment) => (
                    <TableRow key={deployment.id}>
                      <TableCell>{deployment.kind}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            deployment.status === "ok" ? "success" : "danger"
                          }
                        >
                          {deployment.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        {deployment.environment ?? "—"}
                      </TableCell>
                      <TableCell className="font-mono text-[11px]">
                        {deployment.sha?.slice(0, 8) ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs">
                        {deployment.actor}
                        {deployment.approvedBy
                          ? ` / ${deployment.approvedBy}`
                          : ""}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {timeAgo(deployment.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-muted-foreground text-xs">No deployments yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
