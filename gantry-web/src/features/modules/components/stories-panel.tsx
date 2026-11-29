import { useState } from "react";
import { ConfirmAction } from "@/components/common/confirm-action";
import { RiDeleteBinLine } from "@remixicon/react";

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

import type { CatalogItem, Module } from "@/lib/types";
import {
  useCatalogItems,
  useCatalogItemMutations,
  type CatalogItemKind,
} from "../api";
import { ACTOR } from "../actor";

/** Editable first-class story and criterion rows (P17). */
export function StoriesPanel({ module }: { module: Module }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <CatalogItemList
        module={module}
        kind="story"
        title="User stories"
        description="Manual rows survive a re-index. Edits save on blur and are logged."
      />
      <CatalogItemList
        module={module}
        kind="criterion"
        title="Acceptance criteria"
        description="What this module must do to be complete."
      />
    </div>
  );
}

export function CatalogItemList({
  module,
  kind,
  title,
  description,
}: {
  module: Module;
  kind: CatalogItemKind;
  title: string;
  description: string;
}) {
  const [draft, setDraft] = useState("");
  const items = useCatalogItems(module.id, kind);
  const mutations = useCatalogItemMutations(module.repoId, module.id, kind);
  const pending =
    mutations.create.isPending ||
    mutations.update.isPending ||
    mutations.remove.isPending;
  const onError = (error: Error) => toast.error(error.message);

  const add = () => {
    const text = draft.trim();
    if (!text) return;
    mutations.create.mutate(
      { text, actor: ACTOR },
      {
        onSuccess: () => {
          setDraft("");
          toast.success("Added");
        },
        onError,
      },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {items.isPending ? (
          <LoadingBlock rows={2} />
        ) : items.error ? (
          <ErrorBlock error={items.error} />
        ) : (
          <ul className="flex flex-col gap-1.5">
            {items.data?.length ? (
              items.data.map((item) => (
                <CatalogItemRow
                  key={item.id}
                  item={item}
                  title={title}
                  pending={pending}
                  onSave={(text) =>
                    mutations.update.mutate(
                      { id: item.id, text, actor: ACTOR },
                      {
                        onSuccess: () => toast.success("Saved"),
                        onError,
                      },
                    )
                  }
                  onRemove={() =>
                    mutations.remove.mutate(
                      { id: item.id, actor: ACTOR },
                      {
                        onSuccess: () => toast.success("Removed"),
                        onError,
                      },
                    )
                  }
                />
              ))
            ) : (
              <li className="text-muted-foreground text-xs">None yet</li>
            )}
          </ul>
        )}
        <div className="flex gap-2">
          <Input
            className="h-7"
            value={draft}
            placeholder="Add one, then press Enter"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                add();
              }
            }}
          />
          <Button size="sm" disabled={pending || !draft.trim()} onClick={add}>
            Add
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function CatalogItemRow({
  item,
  title,
  pending,
  onSave,
  onRemove,
}: {
  item: CatalogItem;
  title: string;
  pending: boolean;
  onSave: (text: string) => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center gap-1.5">
      <Input
        key={`${item.id}:${item.text}`}
        className="h-7"
        defaultValue={item.text}
        aria-label={`${title} row`}
        onBlur={(event) => {
          const text = event.target.value.trim();
          if (text && text !== item.text) onSave(text);
        }}
      />
      {item.source === "manual" && (
        <Badge variant="outline" className="shrink-0">
          manual
        </Badge>
      )}
      <ConfirmAction
        trigger={
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={`Remove ${item.text}`}
            disabled={pending}
          >
            <RiDeleteBinLine />
          </Button>
        }
        title="Remove this item?"
        description={item.text}
        confirmLabel="Remove"
        destructive
        onConfirm={onRemove}
      />
    </li>
  );
}
