import { useState } from "react";
import { ConfirmAction } from "@/components/common/confirm-action";
import { Checkbox } from "@/components/ui/checkbox";

import { toast } from "sonner";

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

import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { useActor } from "@/features/identity/actor";
import { useAuthConfig } from "@/features/identity/api";

import { SecurityGateBanner } from "@/features/security/components/security-gate";
import { useSecurityGate } from "@/features/security/api";

import { shortSha, timeAgo } from "@/lib/format";
import type { Deployment, Repo } from "@/lib/types";
import { useDeployments, useDeployRepo, useRollbackRepo } from "../api";

/** Manual deploy, recorded rollouts and four-eyes rollbacks (P8/P10). */
export function DeployPanel({ repo }: { repo: Repo }) {
  const deploy = useDeployRepo(repo.id);
  const deployments = useDeployments(repo.id);
  const rollback = useRollbackRepo(repo.id);
  const gate = useSecurityGate(repo.id);
  const { actor, role } = useActor();
  // The override only exists when four-eyes is on; by default one signed-in person approves.
  const authConfig = useAuthConfig().data;
  const demoMode =
    (authConfig?.demoMode ?? false) && (authConfig?.requireFourEyes ?? false);
  const [override, setOverride] = useState(false);
  const [reason, setReason] = useState("");
  const status = repo.lastDeployStatus;
  const needsReason = demoMode && override && reason.trim().length < 3;

  const rollbackInput = () => ({
    actor,
    approvedBy: actor,
    override: demoMode && override,
    reason: reason.trim() || undefined,
  });

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <SecurityGateBanner repoId={repo.id} />
      <Card>
        <CardHeader>
          <CardTitle>Deploy</CardTitle>
          <CardDescription>
            Runs the deploy command from the repo&apos;s clone and records the
            result. Set the command under &quot;Run config&quot;.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <code className="text-xs break-all">
            {repo.deployCommand ?? "No deploy command configured"}
          </code>
          <div className="text-muted-foreground flex items-center gap-2 text-xs">
            {status ? (
              <>
                <Badge
                  variant={
                    status === "ok"
                      ? "default"
                      : status === "running"
                        ? "warning"
                        : "destructive"
                  }
                >
                  {status}
                </Badge>
                {repo.deployEnvironment && (
                  <Badge variant="outline">{repo.deployEnvironment}</Badge>
                )}
                {repo.lastDeployAt && <span>{timeAgo(repo.lastDeployAt)}</span>}
              </>
            ) : (
              <span>Never deployed</span>
            )}
          </div>
          {repo.lastDeployOutput && (
            <pre className="bg-muted text-3xs max-h-48 overflow-auto rounded p-2 font-mono whitespace-pre-wrap">
              {repo.lastDeployOutput}
            </pre>
          )}
          <ConfirmAction
            trigger={
              <Button
                className="self-start"
                disabled={
                  !repo.deployCommand ||
                  deploy.isPending ||
                  gate.data?.allowed === false
                }
              >
                {deploy.isPending ? <Spinner /> : null}
                Deploy now
              </Button>
            }
            title="Deploy now?"
            description="This runs the configured deploy command on the current build."
            confirmLabel="Deploy"
            onConfirm={() =>
              deploy.mutate(
                { actor },
                {
                  onSuccess: () => toast.success("Deploy started"),
                  onError: (error) => toast.error(error.message),
                },
              )
            }
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Deployment history</CardTitle>
          <CardDescription>
            Every rollout is recorded with its SHA and actor. Roll back a
            successful deployment with the configured command; the approver must
            be a different identity unless an override is recorded.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
            <span>Rollback command:</span>
            <code className="break-all">
              {repo.rollbackCommand ?? "Not configured under Run config"}
            </code>
          </div>
          <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
            <span>
              Approving as <strong className="text-foreground">{actor}</strong>{" "}
              ({role})
            </span>
            {demoMode && (
              <label className="flex items-center gap-1">
                <Checkbox
                  checked={override}
                  onCheckedChange={(checked) => setOverride(checked)}
                />
                Override four-eyes
              </label>
            )}
            {demoMode && override && (
              <Input
                aria-label="Override reason"
                className="h-7 w-52"
                placeholder="Reason for override"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
          </div>
          {deployments.data?.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>SHA</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {deployments.data.map((item: Deployment) => (
                  <TableRow key={item.id}>
                    <TableCell className="whitespace-nowrap">
                      {timeAgo(item.createdAt)}
                    </TableCell>
                    <TableCell>{item.kind}</TableCell>
                    <TableCell>
                      <Badge
                        variant={item.status === "ok" ? "default" : "outline"}
                      >
                        {item.status}
                      </Badge>
                      {item.override && (
                        <Badge variant="warning">override</Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {shortSha(item.sha)}
                    </TableCell>
                    <TableCell>{item.actor}</TableCell>
                    <TableCell>
                      {item.kind === "deploy" &&
                        item.status === "ok" &&
                        !item.rolledBackAt && (
                          <ConfirmAction
                            trigger={
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={
                                  !repo.rollbackCommand ||
                                  rollback.isPending ||
                                  needsReason ||
                                  gate.data?.allowed === false
                                }
                              >
                                Roll back
                              </Button>
                            }
                            title="Roll back this deployment?"
                            description="This runs the rollback command and marks the deployment as rolled back."
                            confirmLabel="Roll back"
                            destructive
                            onConfirm={() =>
                              rollback.mutate(
                                {
                                  deploymentId: item.id,
                                  input: rollbackInput(),
                                },
                                {
                                  onSuccess: () =>
                                    toast.success("Rollback started"),
                                  onError: (error) =>
                                    toast.error(error.message),
                                },
                              )
                            }
                          />
                        )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-muted-foreground text-xs">
              No deployments recorded yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
