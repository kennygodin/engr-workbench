import { useState } from "react";

import { useNavigate } from "react-router";

import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { TableCell, TableRow } from "@/components/ui/table";

import { Textarea } from "@/components/ui/textarea";

import type { Endpoint, Feature } from "@/lib/types";
import { useRebuildFeature, useUpdateEndpoint, useUpdateFeature } from "../api";
import { ACTOR } from "../actor";

export function EditableFeature({
  feature,
  moduleId,
  repoId,
}: {
  feature: Feature;
  moduleId: string;
  repoId: string;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(feature.name);
  const [description, setDescription] = useState(feature.description);
  const [stories, setStories] = useState(feature.userStories.join("\n"));
  const update = useUpdateFeature(moduleId);
  const rebuild = useRebuildFeature(repoId);
  const navigate = useNavigate();

  const save = () =>
    update.mutate(
      {
        id: feature.id,
        actor: ACTOR,
        name: name.trim(),
        description: description.trim(),
        userStories: stories
          .split("\n")
          .map((story) => story.trim())
          .filter(Boolean),
      },
      {
        onSuccess: () => {
          setEditing(false);
          toast.success("Feature saved");
        },
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <div className="border p-4">
      {editing ? (
        <div className="flex flex-col gap-2">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="min-h-16"
          />
          <Textarea
            value={stories}
            onChange={(event) => setStories(event.target.value)}
            placeholder="One user story per line"
            className="min-h-16"
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={update.isPending || !name.trim()}
              onClick={save}
            >
              {update.isPending ? <Spinner /> : null}
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="text-xs font-medium">{feature.name}</div>
            <div className="flex gap-1">
              <Button
                size="xs"
                variant="outline"
                disabled={rebuild.isPending}
                onClick={() =>
                  rebuild.mutate(
                    { id: feature.id, actor: ACTOR },
                    {
                      onSuccess: (run) => navigate(`/runs/${run.id}`),
                      onError: (error) => toast.error(error.message),
                    },
                  )
                }
              >
                Rebuild
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => setEditing(true)}
              >
                Edit
              </Button>
            </div>
          </div>
          <p className="text-muted-foreground mt-1 text-xs">
            {feature.description}
          </p>
          {feature.userStories.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5">
              {feature.userStories.map((story) => (
                <li
                  key={story}
                  className="border-primary/40 border-l-2 pl-2.5 text-xs"
                >
                  {story}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

export function EditableEndpointRow({
  endpoint,
  moduleId,
}: {
  endpoint: Endpoint;
  moduleId: string;
}) {
  const [editing, setEditing] = useState(false);
  const [method, setMethod] = useState(endpoint.method);
  const [path, setPath] = useState(endpoint.path);
  const [description, setDescription] = useState(endpoint.description);
  const update = useUpdateEndpoint(moduleId);

  if (editing) {
    return (
      <TableRow>
        <TableCell>
          <Input
            value={method}
            onChange={(event) => setMethod(event.target.value)}
          />
        </TableCell>
        <TableCell>
          <Input
            value={path}
            onChange={(event) => setPath(event.target.value)}
          />
        </TableCell>
        <TableCell>
          <Input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </TableCell>
        <TableCell>
          <div className="flex gap-1">
            <Button
              size="icon-xs"
              disabled={update.isPending || !method.trim() || !path.trim()}
              onClick={() =>
                update.mutate(
                  {
                    id: endpoint.id,
                    actor: ACTOR,
                    method: method.trim(),
                    path: path.trim(),
                    description: description.trim(),
                  },
                  {
                    onSuccess: () => {
                      setEditing(false);
                      toast.success("Endpoint saved");
                    },
                    onError: (error) => toast.error(error.message),
                  },
                )
              }
            >
              Save
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              onClick={() => setEditing(false)}
            >
              ✕
            </Button>
          </div>
        </TableCell>
      </TableRow>
    );
  }

  return (
    <TableRow>
      <TableCell>
        <Badge variant="outline" className="font-mono">
          {endpoint.method}
        </Badge>
      </TableCell>
      <TableCell className="text-2xs font-mono">{endpoint.path}</TableCell>
      <TableCell className="text-muted-foreground whitespace-normal">
        {endpoint.description}
      </TableCell>
      <TableCell>
        <Button size="xs" variant="outline" onClick={() => setEditing(true)}>
          Edit
        </Button>
      </TableCell>
    </TableRow>
  );
}
