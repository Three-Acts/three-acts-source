import { useId } from "react";
import { Checkbox } from "../atoms";
import { capabilityOptions, defaultsLock, switchCapability, type CapabilityChoice, type CapabilityContext } from "./capability-rules";

const sectionClass = "flex flex-col gap-4 border-t border-cms-line p-4 first:border-t-0";

/** One checkbox, with the reason it's locked at the far end of its row. */
function Option({ checked, disabled, label, onChange, reason }: { checked: boolean | undefined; disabled: boolean; label: string; onChange: (checked: boolean) => void; reason?: string }) {
  const reasonId = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <label className="flex shrink-0 items-center gap-2">
        <Checkbox ariaDescribedBy={reason && reasonId} ariaLabel={label} checked={checked ?? false} disabled={disabled} indeterminate={checked === undefined} onChange={onChange} />
        {label}
      </label>
      {reason ? <span className="text-right text-cms-subtle" id={reasonId}>{reason}</span> : null}
    </div>
  );
}

/** What a site can do: its own choice, or the platform defaults. Shared by a new site and Manage capabilities. */
export function CapabilityOptions({ agencyAdmin, busy, choice, context = {}, note, onChange }: {
  agencyAdmin: boolean;
  busy: boolean;
  choice: CapabilityChoice;
  /** The saved capabilities of an existing site. */
  context?: CapabilityContext;
  note?: string;
  onChange: (choice: CapabilityChoice) => void;
}) {
  const locked = defaultsLock(context);
  return (
    <>
      <div className={sectionClass}>
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-2 p-0 font-medium">Optional site capabilities</legend>
          {capabilityOptions(choice, context, agencyAdmin).map((option) => (
            <Option
              checked={option.checked}
              disabled={busy || option.locked}
              key={option.feature}
              label={option.label}
              onChange={(on) => onChange({ ...choice, own: switchCapability(choice.own, option.feature, on) })}
              reason={option.reason}
            />
          ))}
        </fieldset>
        {note ? <p className="m-0 text-cms-muted">{note}</p> : null}
      </div>
      <div className={sectionClass}>
        <Option
          checked={choice.defaults}
          disabled={busy || Boolean(locked)}
          label="Use platform defaults"
          onChange={(defaults) => onChange({ ...choice, defaults })}
          reason={locked}
        />
      </div>
    </>
  );
}
