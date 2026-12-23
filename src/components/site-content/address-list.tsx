import { useRef, useState } from "react";
import { XIcon } from "@phosphor-icons/react";
import { MAX_RECIPIENTS } from "../../cms/site-forms";
import { cn } from "../../lib/class-names";
import { BareIconButton, Button, FormField, Input, Tooltip } from "../atoms";
import { withTyped } from "./form-draft";

type AddressListProps = {
  addresses: string[];
  disabled: boolean;
  /** From a refused save, such as an address the list needs. */
  error?: string;
  label: string;
  onChange: (change: { addresses?: string[]; typed: string }) => void;
  reach: (address: string) => "full" | "notice" | undefined;
  /** The lines between rows run to the edges of the dialog it fills. */
  flush?: boolean;
  /** Typed but not added yet. Saving adds it too. */
  typed: string;
};

/** The people who get an email about a form's messages. */
export function AddressList({ addresses, disabled, error, flush, label, onChange, reach, typed }: AddressListProps) {
  const [refused, setRefused] = useState<string>();
  const root = useRef<HTMLDivElement>(null);
  const focusInput = () => root.current?.querySelector("input")?.focus();

  function add() {
    const next = withTyped(addresses, typed);
    setRefused(next.problem);
    if (!next.problem) onChange({ addresses: next.addresses, typed: "" });
    focusInput();
  }

  return (
    <div ref={root}>
      {addresses.length ? (
        <ul aria-label={label} className={cn("m-0 list-none p-0", !flush && "pt-1.5")}>
          {addresses.map((address) => (
            <li className={cn("flex items-center gap-2 border-b border-cms-line text-ui", flush ? "h-10.25 px-3" : "h-9.25")} key={address}>
              <span className="min-w-0 flex-1 truncate" title={address}>{address}</span>
              {reach(address) === "notice" ? (
                <Tooltip content="They’re told a message arrived, without the answers. Admins of this workspace get the answers too.">
                  <span className="shrink-0 cursor-default text-cms-subtle" tabIndex={0}>Notice only</span>
                </Tooltip>
              ) : null}
              <BareIconButton aria-label={`Remove ${address}`} disabled={disabled} onClick={() => {
                onChange({ addresses: addresses.filter((entry) => entry !== address), typed });
                focusInput();
              }}>
                <XIcon aria-hidden="true" size={14} />
              </BareIconButton>
            </li>
          ))}
        </ul>
      ) : null}
      {addresses.length < MAX_RECIPIENTS ? (
        <div className={cn("flex items-start gap-1.5", flush ? "px-3 pb-3 pt-2" : "mt-1")}>
          <FormField className="mb-0 min-w-0 flex-1" error={refused ?? error} label={<span className="sr-only">Add an email address</span>}>
            <Input
              autoComplete="off"
              disabled={disabled}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !typed.trim()) return;
                event.preventDefault();
                add();
              }}
              onValueChange={(next) => { setRefused(undefined); onChange({ typed: next }); }}
              placeholder="name@example.com"
              type="email"
              value={typed}
            />
          </FormField>
          <Button className="mt-1" disabled={disabled} onClick={() => { if (typed.trim()) add(); else focusInput(); }}>Add</Button>
        </div>
      ) : <p className={cn("m-0 text-ui text-cms-subtle", flush ? "p-3" : "mt-2")}>You’ve added the most addresses allowed ({MAX_RECIPIENTS}).</p>}
    </div>
  );
}
