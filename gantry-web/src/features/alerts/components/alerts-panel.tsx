import { useState, type FormEvent } from "react";
import { RiNotificationLine } from "@remixicon/react";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/empty-state";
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
import { timeAgo } from "@/lib/format";
import type { AlertRule } from "@/lib/types";
import {
  useAlerts,
  useAlertRules,
  useCreateAlertRule,
  useDeleteAlertRule,
  useResolveAlert,
  useUpdateAlertRule,
  type AlertRuleInput,
} from "../api";

const TRIGGERS = [
  "any",
  "run_failed",
  "verify_failed",
  "health_down",
  "critical_finding",
];
const SEVERITIES = ["any", "info", "warning", "critical"];
const CHANNELS = ["in_app", "slack"];

const severityTone = {
  critical: "danger",
  warning: "warning",
  info: "info",
} as const;

const emptyDraft: AlertRuleInput = {
  name: "",
  trigger: "run_failed",
  severity: "any",
  channels: ["in_app"],
  cooldownMinutes: 30,
  enabled: true,
};

/** Alert rules and the in-app inbox for one repo (P11). */
export function AlertsPanel({ repoId }: { repoId: string }) {
  const rules = useAlertRules(repoId);
  const alerts = useAlerts(repoId);
  const create = useCreateAlertRule(repoId);
  const update = useUpdateAlertRule(repoId);
  const remove = useDeleteAlertRule(repoId);
  const resolve = useResolveAlert(repoId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AlertRuleInput>(emptyDraft);
  const [filter, setFilter] = useState("open");

  if (rules.isPending || alerts.isPending) return <LoadingBlock rows={5} />;
  if (rules.error) return <ErrorBlock error={rules.error} />;
  if (alerts.error) return <ErrorBlock error={alerts.error} />;

  const ruleList = rules.data ?? [];
  const alertList = (alerts.data ?? []).filter(
    (alert) => filter === "all" || alert.status === filter,
  );
  const openCount = (alerts.data ?? []).filter(
    (alert) => alert.status === "open",
  ).length;
  const saving = create.isPending || update.isPending;

  const resetDraft = () => {
    setEditingId(null);
    setDraft(emptyDraft);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim()) {
      toast.error("Give the rule a name");
      return;
    }
    const input: AlertRuleInput = {
      ...draft,
      name: draft.name.trim(),
    };
    if (editingId) {
      update.mutate(
        { id: editingId, ...input },
        {
          onSuccess: () => {
            toast.success("Alert rule updated");
            resetDraft();
          },
          onError: (error) => toast.error(error.message),
        },
      );
    } else {
      create.mutate(input, {
        onSuccess: () => {
          toast.success("Alert rule created");
          resetDraft();
        },
        onError: (error) => toast.error(error.message),
      });
    }
  };

  const startEdit = (rule: AlertRule) => {
    setEditingId(rule.id);
    setDraft({
      name: rule.name,
      trigger: rule.trigger,
      severity: rule.severity,
      channels: rule.channels,
      cooldownMinutes: rule.cooldownMinutes,
      enabled: rule.enabled,
    });
  };

  const toggleChannel = (channel: string) => {
    setDraft((current) => ({
      ...current,
      channels: current.channels.includes(channel)
        ? current.channels.filter((item) => item !== channel)
        : [...current.channels, channel],
    }));
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Alert rules</CardTitle>
          <CardDescription>
            Rules watch run failures, verification failures, health checks and
            critical security findings. Repeats of the same entity are deduped
            for the rule&apos;s cooldown window.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {ruleList.length > 0 ? (
            <div className="border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Trigger</TableHead>
                    <TableHead>Severity</TableHead>
                    <TableHead>Channels</TableHead>
                    <TableHead className="text-right">Cooldown</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ruleList.map((rule) => (
                    <TableRow key={rule.id}>
                      <TableCell>
                        <span className="font-medium">{rule.name}</span>
                        {!rule.enabled && (
                          <Badge variant="neutral" className="ml-2">
                            disabled
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-[11px]">
                        {rule.trigger}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{rule.severity}</Badge>
                      </TableCell>
                      <TableCell className="text-[11px]">
                        {rule.channels.join(", ") || "none"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {rule.cooldownMinutes}m
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => startEdit(rule)}
                          >
                            Edit
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={remove.isPending}
                            onClick={() =>
                              remove.mutate(rule.id, {
                                onSuccess: () =>
                                  toast.success("Alert rule deleted"),
                                onError: (error) => toast.error(error.message),
                              })
                            }
                          >
                            Delete
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <EmptyState
              icon={<RiNotificationLine />}
              title="No alert rules yet"
              description="Add a rule below to start routing failures to the in-app inbox or Slack."
            />
          )}

          <form
            onSubmit={submit}
            className="border-border grid gap-3 border-t pt-3 md:grid-cols-2"
          >
            <div className="flex flex-col gap-1">
              <Label htmlFor="alert-name">Name</Label>
              <Input
                id="alert-name"
                value={draft.name}
                maxLength={120}
                placeholder="Critical failures"
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="alert-trigger">Trigger</Label>
              <select
                id="alert-trigger"
                className="border-border bg-background h-8 border px-2 text-xs"
                value={draft.trigger}
                onChange={(event) =>
                  setDraft({ ...draft, trigger: event.target.value })
                }
              >
                {TRIGGERS.map((trigger) => (
                  <option key={trigger} value={trigger}>
                    {trigger}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="alert-severity">Minimum severity</Label>
              <select
                id="alert-severity"
                className="border-border bg-background h-8 border px-2 text-xs"
                value={draft.severity}
                onChange={(event) =>
                  setDraft({ ...draft, severity: event.target.value })
                }
              >
                {SEVERITIES.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="alert-cooldown">Cooldown (minutes)</Label>
              <Input
                id="alert-cooldown"
                type="number"
                min={0}
                max={1440}
                value={draft.cooldownMinutes}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    cooldownMinutes: Number(event.target.value),
                  })
                }
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label>Channels</Label>
              <div className="flex items-center gap-4 text-xs">
                {CHANNELS.map((channel) => (
                  <label key={channel} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={draft.channels.includes(channel)}
                      onChange={() => toggleChannel(channel)}
                    />
                    {channel}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="alert-enabled">Status</Label>
              <select
                id="alert-enabled"
                className="border-border bg-background h-8 border px-2 text-xs"
                value={draft.enabled ? "enabled" : "disabled"}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    enabled: event.target.value === "enabled",
                  })
                }
              >
                <option value="enabled">enabled</option>
                <option value="disabled">disabled</option>
              </select>
            </div>
            <div className="flex items-end gap-2 md:col-span-2">
              <Button type="submit" disabled={saving}>
                {saving ? <Spinner /> : null}
                {editingId ? "Save rule" : "Add rule"}
              </Button>
              {editingId && (
                <Button type="button" variant="ghost" onClick={resetDraft}>
                  Cancel
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            Alert history {openCount > 0 ? `(${openCount} open)` : ""}
          </CardTitle>
          <CardDescription>
            Open alerts can be resolved after the underlying issue is handled.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <label className="text-muted-foreground text-[11px]">Show</label>
            <select
              className="border-border bg-background h-7 border px-2 text-[11px]"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="open">open</option>
              <option value="resolved">resolved</option>
              <option value="all">all</option>
            </select>
          </div>
          {alertList.length > 0 ? (
            <div className="border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Alert</TableHead>
                    <TableHead>Trigger</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {alertList.map((alert) => (
                    <TableRow key={alert.id}>
                      <TableCell className="text-muted-foreground text-[11px]">
                        {timeAgo(alert.createdAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={
                              severityTone[
                                alert.severity as keyof typeof severityTone
                              ] ?? "neutral"
                            }
                          >
                            {alert.severity}
                          </Badge>
                          <span className="font-medium">{alert.title}</span>
                        </div>
                        <span className="text-muted-foreground block text-[11px]">
                          {alert.summary}
                        </span>
                      </TableCell>
                      <TableCell className="font-mono text-[11px]">
                        {alert.trigger}
                      </TableCell>
                      <TableCell className="text-right">
                        {alert.status === "open" ? (
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={resolve.isPending}
                            onClick={() =>
                              resolve.mutate(alert.id, {
                                onSuccess: () =>
                                  toast.success("Alert resolved"),
                                onError: (error) => toast.error(error.message),
                              })
                            }
                          >
                            Resolve
                          </Button>
                        ) : (
                          <Badge variant="success">resolved</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <EmptyState
              icon={<RiNotificationLine />}
              title={filter === "open" ? "No open alerts" : "Nothing to show"}
              description="Alerts appear here when a matching rule fires."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
