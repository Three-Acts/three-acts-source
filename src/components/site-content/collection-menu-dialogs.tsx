import type { SiteAdministration } from "../../cms/backend-context";
import type { SiteSchema } from "../../cms/site-schema";
import { ConfirmDialog, useToast } from "../atoms";
import { applyDraft, collectionDraft } from "./collection-draft";
import { RenameContentDialog } from "./content-dialogs";
import { useMenuFailure } from "./use-failure-toast";

type CollectionMenuDialogProps = {
  action: "rename" | "delete";
  collection: { id: string; label: string; fields: number };
  content: SiteAdministration["content"];
  onChanged: () => void;
  onClose: () => void;
  taken: readonly string[];
};

/** What a collection's menu asks before it renames or deletes one. */
export default function CollectionMenuDialog({ action, collection: { fields, id, label }, content, onChanged, onClose, taken }: CollectionMenuDialogProps) {
  const toast = useToast();
  const fail = useMenuFailure("Someone else changed the collections just now. Try again.");

  async function rename(name: string): Promise<string | undefined> {
    try {
      const { collections, version }: SiteSchema = await content.schema();
      const collection = collections.find((entry) => entry.id === id);
      if (!collection) return "This collection has been deleted.";
      const next = applyDraft({ ...collectionDraft(collection), label: name }, collections, { taken });
      if (next.problems.label) return next.problems.label;
      await content.updateSchema(version, next.collections);
    } catch (error) {
      fail(`Couldn’t rename “${label}”`, error);
      return undefined;
    }
    toast.push({ tone: "success", title: `Renamed to “${name}”`, duration: 4000 });
    onChanged();
  }

  async function remove() {
    try {
      const { version } = await content.schema();
      await content.removeFromSchema({ kind: "collection", collectionId: id, expectedVersion: version });
    } catch (error) {
      fail(`Couldn’t delete “${label}”`, error);
      return;
    }
    toast.push({ tone: "success", title: `Deleted “${label}”`, duration: 4000 });
    onChanged();
  }

  if (action === "rename") return <RenameContentDialog current={label} onClose={onClose} rename={rename} />;
  return (
    <ConfirmDialog
      description={`${label}${fields ? ` and its ${fields} ${fields === 1 ? "field" : "fields"}` : ""} will be deleted, and pages that list it will have nothing to show. You can only delete a collection with no items in it. This can’t be undone.`}
      onConfirm={() => void remove()}
      onOpenChange={(open) => { if (!open) onClose(); }}
      open
      title={`Delete the collection “${label}”?`}
    />
  );
}
