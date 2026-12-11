import { useState } from "react";
import { fieldRefusal, type FieldRefusal } from "./dialog-errors";

/**
 * A form in a dialog that keeps what was typed when the request fails. A
 * refusal about one of `fields` shows under that field; anything else goes
 * to `onFailure` (a toast, with Try again when trying again can help), and
 * the dialog stays open. The caller gives each opening a new `key`, so every
 * dialog starts empty.
 */
export function useDialogForm<T, F extends string>(options: {
  fields: readonly F[];
  submit: () => Promise<T>;
  onDone: (result: T) => void;
  onFailure: (error: unknown, retry: () => void) => void;
  fieldMessage?: (refusal: FieldRefusal) => string;
}) {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<F, string>>>({});

  async function run() {
    setBusy(true);
    try {
      options.onDone(await options.submit());
    } catch (error) {
      const refusal = fieldRefusal(error);
      if (refusal && (options.fields as readonly string[]).includes(refusal.field)) {
        setErrors({ [refusal.field]: options.fieldMessage?.(refusal) ?? refusal.message } as Partial<Record<F, string>>);
      } else {
        options.onFailure(error, () => void run());
      }
    } finally {
      setBusy(false);
    }
  }
  return { busy, errors, setErrors, run };
}
