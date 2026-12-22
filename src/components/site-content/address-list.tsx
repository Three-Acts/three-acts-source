import { useRef, useState } from "react";
import { XIcon } from "@phosphor-icons/react";
import { addressProblem, MAX_RECIPIENTS, normalizeAddress } from "../../cms/site-forms";
import { BareIconButton, Button, FormField, Input } from "../atoms";

type AddressListProps = {
  addresses: string[];
  disabled: boolean;
  /** From a refused save, such as an address the list needs. */
  error?: string;
  label: string;
  onChange: (addresses: string[]) => void;
  /** Text typed but not added yet. Saving would lose it, so the form asks first. */
  onPending: (pending: boolean) => void;
  reach: (address: string) => "full" | "notice" | undefined;
};

/** The people who get an email about a form, and who among them sees only a notice. */
export function AddressList({ addresses, disabled, error, label, onChange, onPending, reach }: AddressListProps) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string>();
  const input = useRef<HTMLDivElement>(null);
  const full = addresses.length >= MAX_RECIPIENTS;

  function type(next: string) {
    setText(next);
    setProblem(undefined);
    onPending(next.trim() !== "");
  }
  function add() {
    const refused = addressProblem(text, addresses);
    if (refused) return setProblem(refused);
    onChange([...addresses, normalizeAddress(text)]);
    type("");
    input.current?.querySelector("input")?.focus();
  }

  return (
    <div className="grid gap-2" ref={input}>
      {addresses.length ? (
        <ul aria-label={label} className="m-0 grid list-none gap-1 p-0">
          {addresses.map((address) => (
            <li className="flex h-control items-center gap-2 rounded-cms border border-cms-line-strong bg-cms-surface pl-2 pr-1" key={address}>
              <span className="min-w-0 flex-1 truncate" title={address}>{address}</span>
              {reach(address) === "notice" ? <span className="shrink-0 rounded-cms-sm bg-cms-raised px-1.5 text-cms-muted">Notice only</span> : null}
              <BareIconButton aria-label={`Remove ${address}`} className="text-cms-muted hover:text-cms-danger" disabled={disabled} onClick={() => {
                onChange(addresses.filter((entry) => entry !== address));
                input.current?.querySelector("input")?.focus();
              }}>
                <XIcon aria-hidden="true" size={13} />
              </BareIconButton>
            </li>
          ))}
        </ul>
      ) : null}
      {full ? <p className="m-0 text-cms-subtle">You’ve added the most addresses allowed ({MAX_RECIPIENTS}).</p> : (
        <div className="flex items-start gap-1.5">
          <FormField className="mb-0 min-w-0 flex-1" error={problem ?? error} label={<span className="sr-only">Add an email address</span>}>
            <Input
              autoComplete="off"
              disabled={disabled}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !text.trim()) return;
                event.preventDefault();
                add();
              }}
              onValueChange={type}
              placeholder="name@studio.com"
              type="email"
              value={text}
            />
          </FormField>
          <Button className="mt-1" disabled={disabled || !text.trim()} onClick={add}>Add address</Button>
        </div>
      )}
      <p className="m-0 text-cms-subtle">
        Admins of this workspace get the full answers.{addresses.some((address) => reach(address) === "notice") ? " “Notice only” addresses are told a message arrived, without the answers, unless your developer gave them access to messages." : " Anyone else is told a message arrived, without the answers."}
      </p>
    </div>
  );
}
