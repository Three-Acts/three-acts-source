import type { SiteAdministration } from "../../cms/backend-context";
import { plural } from "../../lib/plural";
import { ConfirmDialog, useToast } from "../atoms";
import { RenameContentDialog } from "./content-dialogs";
import { applyForm, formDraft, formRows, withoutForm } from "./form-draft";
import { useMenuFailure } from "./use-failure-toast";

type FormMenuDialogProps = {
  action: "rename" | "delete";
  content: SiteAdministration["content"];
  form: { id: string; label: string; messages: number };
  onChanged: () => void;
  onClose: () => void;
};

const DELETED = "This form has been deleted.";

/** What a form's menu asks before it renames or deletes one. */
export default function FormMenuDialog({ action, content, form: { id, label, messages }, onChanged, onClose }: FormMenuDialogProps) {
  const toast = useToast();
  const fail = useMenuFailure("Someone else changed the forms just now. Try again.");

  async function rename(name: string): Promise<string | undefined> {
    try {
      const settings = await content.forms();
      const row = formRows(settings).find((entry) => entry.id === id);
      if (!row) return DELETED;
      const { definitions, problems } = applyForm({ ...formDraft(row, settings), label: name }, settings);
      if (problems.label) return problems.label;
      await content.updateForms({ expectedVersion: settings.version, definitions });
    } catch (error) {
      fail(`Couldn’t rename “${label}”`, error);
      return undefined;
    }
    toast.push({ tone: "success", title: `Renamed to “${name}”`, duration: 4000 });
    onChanged();
  }

  async function remove() {
    try {
      const settings = await content.forms();
      await content.updateForms({ expectedVersion: settings.version, ...withoutForm(id, settings) });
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
      confirmDisabled={messages > 0}
      description={messages
        ? `It still has ${plural(messages, "message")}. Delete ${messages === 1 ? "it" : "them"} first. To stop new ones, edit the form and switch off “Accept new messages”.`
        : "This can’t be undone."}
      onConfirm={() => void remove()}
      onOpenChange={(open) => { if (!open) onClose(); }}
      open
      title={`Delete the form “${label}”?`}
    />
  );
}
