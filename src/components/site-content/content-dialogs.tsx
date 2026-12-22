import { useId, useState, type FormEvent } from "react";
import { Button, FormField, Input, Modal } from "../atoms";

type RenameContentDialogProps = {
  current: string;
  onClose: () => void;
  /** Saves the name. Answers with what's wrong with it, or nothing once it's saved. */
  rename: (name: string) => Promise<string | undefined>;
};

/** Renames a collection or a form from its menu. */
export function RenameContentDialog({ current, onClose, rename }: RenameContentDialogProps) {
  const id = useId();
  const [name, setName] = useState(current);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const changed = Boolean(name.trim()) && name.trim() !== current;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !changed) return;
    setBusy(true);
    const found = await rename(name.trim());
    setBusy(false);
    setProblem(found);
    if (!found) onClose();
  }

  return (
    <Modal
      className="w-110"
      footer={<>
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
        <Button disabled={busy || !changed} form={id} type="submit" variant="primary">{busy ? "Saving…" : "Save"}</Button>
      </>}
      onClose={() => { if (!busy) onClose(); }}
      open
      title={`Rename ${current}`}
    >
      <form aria-busy={busy || undefined} id={id} noValidate onSubmit={(event) => void submit(event)}>
        <FormField error={problem} label="Name" required>
          <Input
            autoFocus
            disabled={busy}
            // Renaming usually means replacing: start with the old name selected.
            onFocus={(event) => event.currentTarget.select()}
            onValueChange={(next) => { setName(next); setProblem(undefined); }}
            value={name}
          />
        </FormField>
      </form>
    </Modal>
  );
}
