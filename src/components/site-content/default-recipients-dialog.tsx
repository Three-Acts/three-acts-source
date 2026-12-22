import { useId, useState, type FormEvent } from "react";
import type { SiteAdministration } from "../../cms/backend-context";
import { useAddressReach } from "../../hooks/use-address-reach";
import { useSiteContent } from "../../hooks/use-site-content";
import { Button, Modal, useToast } from "../atoms";
import { AddressList } from "./address-list";
import { contentFailure } from "./content-errors";
import { ContentStatus } from "./content-status";
import { applyAddresses, withTyped } from "./form-draft";
import { useFailureToast } from "./use-failure-toast";

type Props = {
  administration: Pick<SiteAdministration, "content" | "members" | "slug">;
  onClose: () => void;
};

/** Who gets an email about the forms that don't name anyone themselves. */
export default function DefaultRecipientsDialog({ administration, onClose }: Props) {
  const { content } = administration;
  const id = useId();
  const toast = useToast();
  const problem = useFailureToast();
  const reach = useAddressReach(administration);
  const { failure, reload, value: settings } = useSiteContent(content.forms, "The addresses couldn’t be loaded. Check your connection and try again.");
  const [edited, setEdited] = useState<{ addresses: string[]; typed: string }>();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const draft = edited ?? { addresses: settings?.recipients.default ?? [], typed: "" };
  const next = withTyped(draft.addresses, draft.typed);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!settings || busy) return;
    setChecked(true);
    if (next.problem) return;
    const change = applyAddresses(next.addresses, settings);
    if (!change) return onClose();
    setBusy(true);
    try {
      await content.updateForms({ expectedVersion: settings.version, ...change });
      toast.push({ tone: "success", title: "Saved the default email recipients", duration: 4000 });
      onClose();
    } catch (error) {
      setBusy(false);
      problem.show("Couldn’t save the default email recipients", contentFailure(error, "Your changes are still here. Check your connection and try again."), {
        title: "Someone else changed the forms",
        load: () => { setEdited(undefined); setChecked(false); reload(); }
      });
    }
  }

  return (
    <Modal
      bodyClassName="p-0"
      className="w-110"
      footer={<>
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
        <Button disabled={busy || !settings} form={id} type="submit" variant="primary">{busy ? "Saving…" : "Save changes"}</Button>
      </>}
      onClose={() => { if (!busy) onClose(); }}
      open
      title="Default email recipients"
    >
      {settings ? (
        <form aria-busy={busy || undefined} id={id} noValidate onSubmit={(event) => void save(event)}>
          <p className="m-0 border-b border-cms-line p-3 text-cms-muted">
            {settings.environmentInbox ? "Your developer chose who gets an email, outside Source. The addresses you save here replace theirs for every form."
              : "They get an email about every form that doesn’t have its own addresses."}
          </p>
          <AddressList
            addresses={draft.addresses}
            disabled={busy}
            error={checked ? next.problem : undefined}
            flush
            label="Default email recipients"
            onChange={(change) => { setChecked(false); setEdited({ ...draft, ...change }); }}
            reach={reach}
            typed={draft.typed}
          />
        </form>
      ) : <div className="p-3"><ContentStatus failure={failure} label="Loading the addresses…" onRetry={reload} /></div>}
    </Modal>
  );
}
