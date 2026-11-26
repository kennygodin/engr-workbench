import { useState, type FormEvent } from "react";
import {
  RiAddLine,
  RiCheckLine,
  RiDeleteBinLine,
  RiExternalLinkLine,
  RiRobotLine,
} from "@remixicon/react";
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
import { Textarea } from "@/components/ui/textarea";
import { useActor } from "@/features/identity/actor";
import type {
  ApiProvider,
  ApiSuggestion,
  RegistryEndpoint,
  Repo,
} from "@/lib/types";
import {
  useApiRegistry,
  useApiSuggestions,
  useApplyApiSuggestions,
  useClassifyEndpoint,
  useCreateApiProvider,
  useDeleteApiProvider,
  useUpdateApiProvider,
  type ProviderInput,
} from "../api";

const selectClass = "border-border bg-background h-8 border px-2 text-xs";
const inputClass = "h-8 text-xs";
const authOptions = ["none", "api_key", "oauth2", "bearer", "basic", "mtls"];

const emptyProvider: ProviderInput = {
  name: "",
  auth: "none",
  owner: "",
  docsUrl: "",
  description: "",
  actor: "user",
};

export function ApiRegistryPanel({ repo }: { repo: Repo }) {
  const { actor } = useActor();
  const registry = useApiRegistry(repo.id);
  const suggestions = useApiSuggestions(repo.id);
  const createProvider = useCreateApiProvider(repo.id);
  const updateProvider = useUpdateApiProvider(repo.id);
  const deleteProvider = useDeleteApiProvider(repo.id);
  const applySuggestions = useApplyApiSuggestions(repo.id);
  const [draft, setDraft] = useState<ProviderInput>(emptyProvider);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [kindFilter, setKindFilter] = useState("all");

  if (registry.isPending) return <LoadingBlock rows={5} />;
  if (registry.error) return <ErrorBlock error={registry.error} />;

  const { providers, endpoints, summary } = registry.data;
  const proposed = suggestions.data ?? [];
  const visibleEndpoints = endpoints.filter(
    (endpoint) => kindFilter === "all" || endpoint.kind === kindFilter,
  );

  const submitProvider = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim()) return;
    const payload = { ...draft, actor };
    if (editingId) {
      updateProvider.mutate(
        { ...payload, id: editingId },
        {
          onSuccess: () => {
            toast.success("Provider updated");
            resetForm();
          },
          onError: (error) => toast.error(error.message),
        },
      );
    } else {
      createProvider.mutate(payload, {
        onSuccess: () => {
          toast.success("Provider registered");
          resetForm();
        },
        onError: (error) => toast.error(error.message),
      });
    }
  };

  const resetForm = () => {
    setDraft(emptyProvider);
    setEditingId(null);
    setShowForm(false);
  };

  const startEdit = (provider: ApiProvider) => {
    setEditingId(provider.id);
    setDraft({
      name: provider.name,
      auth: provider.auth,
      owner: provider.owner ?? "",
      docsUrl: provider.docsUrl ?? "",
      description: provider.description ?? "",
      actor,
    });
    setShowForm(true);
  };

  const toggleSelected = (endpointId: string) =>
    setSelected((current) =>
      current.includes(endpointId)
        ? current.filter((id) => id !== endpointId)
        : [...current, endpointId],
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-5">
        {[
          ["Endpoints", summary.total],
          ["Internal", summary.internal],
          ["Third-party", summary.thirdParty],
          ["Linked", summary.linked],
          ["Unlinked", summary.unlinked],
        ].map(([label, value]) => (
          <Card key={String(label)} size="sm">
            <CardContent className="flex items-center justify-between">
              <span className="text-muted-foreground">{label}</span>
              <span className="font-mono text-base">{value}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Third-party API registry</CardTitle>
          <CardDescription>
            Provider, auth scheme, owner and docs for the external services this
            repo consumes.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={showForm ? "outline" : "default"}
              onClick={() => {
                setShowForm(!showForm);
                if (showForm) resetForm();
              }}
            >
              <RiAddLine data-icon="inline-start" />
              {showForm ? "Close form" : "Add provider"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={applySuggestions.isPending}
              onClick={() => setShowSuggestions(!showSuggestions)}
            >
              <RiRobotLine data-icon="inline-start" />
              Suggestions ({proposed.length})
            </Button>
            {showSuggestions && (
              <Button
                size="sm"
                disabled={!selected.length || applySuggestions.isPending}
                onClick={() =>
                  applySuggestions.mutate(
                    { endpointIds: selected, actor },
                    {
                      onSuccess: () => {
                        toast.success(
                          `Applied ${selected.length} suggestion(s)`,
                        );
                        setSelected([]);
                      },
                      onError: (error) => toast.error(error.message),
                    },
                  )
                }
              >
                {applySuggestions.isPending ? <Spinner /> : <RiCheckLine />}
                Apply selected
              </Button>
            )}
          </div>

          {showForm && (
            <form
              className="grid gap-3 md:grid-cols-2"
              onSubmit={submitProvider}
            >
              <div className="flex flex-col gap-1">
                <Label htmlFor="provider-name">Provider</Label>
                <Input
                  id="provider-name"
                  className={inputClass}
                  value={draft.name}
                  onChange={(event) =>
                    setDraft({ ...draft, name: event.target.value })
                  }
                  placeholder="Stripe"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="provider-auth">Auth</Label>
                <select
                  id="provider-auth"
                  className={selectClass}
                  value={draft.auth}
                  onChange={(event) =>
                    setDraft({ ...draft, auth: event.target.value })
                  }
                >
                  {authOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="provider-owner">Owner</Label>
                <Input
                  id="provider-owner"
                  className={inputClass}
                  value={draft.owner ?? ""}
                  onChange={(event) =>
                    setDraft({ ...draft, owner: event.target.value })
                  }
                  placeholder="Payments team"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="provider-docs">Docs URL</Label>
                <Input
                  id="provider-docs"
                  className={inputClass}
                  value={draft.docsUrl ?? ""}
                  onChange={(event) =>
                    setDraft({ ...draft, docsUrl: event.target.value })
                  }
                  placeholder="https://docs.example.com/api"
                />
              </div>
              <div className="flex flex-col gap-1 md:col-span-2">
                <Label htmlFor="provider-description">Notes</Label>
                <Textarea
                  id="provider-description"
                  value={draft.description ?? ""}
                  onChange={(event) =>
                    setDraft({ ...draft, description: event.target.value })
                  }
                  rows={2}
                />
              </div>
              <div className="flex items-end gap-2 md:col-span-2">
                <Button type="submit" size="sm" disabled={!draft.name.trim()}>
                  {editingId ? "Save provider" : "Register provider"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={resetForm}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {showSuggestions && (
            <div className="border-border bg-muted/30 flex flex-col gap-1 border p-2">
              {proposed.length === 0 ? (
                <p className="text-muted-foreground text-xs">
                  No classification changes suggested.
                </p>
              ) : (
                proposed.map((suggestion) => (
                  <SuggestionRow
                    key={suggestion.endpointId}
                    suggestion={suggestion}
                    checked={selected.includes(suggestion.endpointId)}
                    onToggle={() => toggleSelected(suggestion.endpointId)}
                  />
                ))
              )}
            </div>
          )}

          {providers.length === 0 ? (
            <EmptyState
              icon={<RiAddLine />}
              title="No providers yet"
              description="Register a consumed API or apply a suggestion to create one."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Provider</TableHead>
                  <TableHead>Auth</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead>Docs</TableHead>
                  <TableHead className="text-right">Endpoints</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {providers.map((provider) => (
                  <TableRow key={provider.id}>
                    <TableCell className="font-medium">
                      {provider.name}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{provider.auth}</Badge>
                    </TableCell>
                    <TableCell>{provider.owner ?? "—"}</TableCell>
                    <TableCell>
                      {provider.docsUrl ? (
                        <a
                          className="inline-flex items-center gap-1 underline"
                          href={provider.docsUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Docs
                          <RiExternalLinkLine className="size-3" />
                        </a>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {provider.endpointCount}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => startEdit(provider)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            deleteProvider.mutate(
                              { id: provider.id, actor },
                              {
                                onSuccess: () =>
                                  toast.success("Provider removed"),
                                onError: (error) => toast.error(error.message),
                              },
                            )
                          }
                        >
                          <RiDeleteBinLine />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Endpoint classification</CardTitle>
          <CardDescription>
            Internal routes stay internal; consumed APIs can be linked to a
            registered provider. Edits survive re-indexing.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="kind-filter"
              className="text-muted-foreground text-xs"
            >
              Show
            </label>
            <select
              id="kind-filter"
              className={selectClass}
              value={kindFilter}
              onChange={(event) => setKindFilter(event.target.value)}
            >
              <option value="all">All</option>
              <option value="internal">Internal</option>
              <option value="third_party">Third-party</option>
            </select>
          </div>
          {visibleEndpoints.length === 0 ? (
            <EmptyState
              icon={<RiRobotLine />}
              title="No endpoints"
              description="Re-index a repo to populate its endpoints."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Module / route</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleEndpoints.map((endpoint) => (
                  <EndpointRow
                    key={endpoint.id}
                    repoId={repo.id}
                    endpoint={endpoint}
                    providers={providers}
                    actor={actor}
                    suggestion={proposed.find(
                      (item) => item.endpointId === endpoint.id,
                    )}
                  />
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SuggestionRow({
  suggestion,
  checked,
  onToggle,
}: {
  suggestion: ApiSuggestion;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-xs">
      <input type="checkbox" checked={checked} onChange={onToggle} />
      <span className="font-mono">
        {suggestion.method} {suggestion.path}
      </span>
      <span>
        {suggestion.currentKind} → {suggestion.suggestedKind}
        {suggestion.providerName ? ` (${suggestion.providerName})` : ""}
      </span>
      <span className="text-muted-foreground">{suggestion.reason}</span>
    </label>
  );
}

function EndpointRow({
  repoId,
  endpoint,
  providers,
  actor,
  suggestion,
}: {
  repoId: string;
  endpoint: RegistryEndpoint;
  providers: ApiProvider[];
  actor: string;
  suggestion?: ApiSuggestion;
}) {
  const classify = useClassifyEndpoint(repoId);
  const [kind, setKind] = useState(endpoint.kind);
  const [providerId, setProviderId] = useState(endpoint.providerId ?? "");
  const [notes, setNotes] = useState(endpoint.notes ?? "");
  const dirty =
    kind !== endpoint.kind ||
    providerId !== (endpoint.providerId ?? "") ||
    notes !== (endpoint.notes ?? "");

  return (
    <TableRow>
      <TableCell>
        <div className="font-medium">{endpoint.module.name}</div>
        <div className="text-muted-foreground font-mono text-xs">
          {endpoint.method} {endpoint.path}
        </div>
        {suggestion && (
          <Badge variant="outline" className="mt-1">
            Suggested: {suggestion.suggestedKind}
          </Badge>
        )}
      </TableCell>
      <TableCell>
        <select
          className={selectClass}
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="internal">internal</option>
          <option value="third_party">third_party</option>
        </select>
      </TableCell>
      <TableCell>
        <select
          className={selectClass}
          value={providerId}
          onChange={(event) => setProviderId(event.target.value)}
        >
          <option value="">—</option>
          {providers.map((provider) => (
            <option key={provider.id} value={provider.id}>
              {provider.name}
            </option>
          ))}
        </select>
      </TableCell>
      <TableCell>
        <Input
          className="h-8 w-48 text-xs"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Rotation, owner, scope…"
        />
      </TableCell>
      <TableCell className="text-right">
        <Button
          size="sm"
          variant="ghost"
          disabled={!dirty || classify.isPending}
          onClick={() =>
            classify.mutate(
              {
                id: endpoint.id,
                kind,
                providerId: providerId || null,
                notes,
                actor,
              },
              {
                onSuccess: () => toast.success("Endpoint classification saved"),
                onError: (error) => toast.error(error.message),
              },
            )
          }
        >
          Save
        </Button>
      </TableCell>
    </TableRow>
  );
}
