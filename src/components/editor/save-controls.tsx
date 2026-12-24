import { useState } from "react";
import { CheckIcon, RadioButtonIcon, SpinnerGapIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { Button, Tooltip } from "../atoms";
import type { SaveStateKind } from "./save-state";

/** The save state as a live status. The label fades in only when it settles, never on the flips a keystroke causes. */
export function SaveStateLabel({ kind, label }: { kind: SaveStateKind; label: string }) {
  const settles = kind === "saved" || kind === "failed" || kind === "invalid" || kind === "conflict";
  return (
    <p aria-live="polite" className="m-0 flex items-center gap-1.5" role="status">
      <SaveStateIcon kind={kind} />
      <span className={cn(settles && "transition-[opacity,translate] duration-150 ease-out starting:translate-y-0.5 starting:opacity-0")} key={kind}>
        {label}
      </span>
    </p>
  );
}

/** One 12px glyph per save state, in its status hue (Figma SettingsHeader › Save state). */
function SaveStateIcon({ kind }: { kind: SaveStateKind }) {
  if (kind === "saved") return <CheckIcon aria-hidden="true" className="shrink-0 text-cms-success" size={12} />;
  if (kind === "saving" || kind === "uploading") return <SpinnerGapIcon aria-hidden="true" className="shrink-0 text-cms-pending motion-safe:animate-spin" size={12} />;
  if (kind === "unsaved") return <RadioButtonIcon aria-hidden="true" className="shrink-0 text-cms-draft" size={12} />;
  return <WarningCircleIcon aria-hidden="true" className={cn("shrink-0", kind === "missing" ? "text-cms-draft" : "text-cms-danger")} size={12} />;
}

export function SaveChangesButton({ disabled, onSave, saving, variant = "normal" }: { disabled: boolean; onSave: () => void; saving: boolean; variant?: "normal" | "primary" }) {
  // A pending or completed save should not drop keyboard focus to the document.
  // Once focus leaves, the inactive button is natively disabled and skipped again.
  const [focused, setFocused] = useState(false);
  return (
    <Tooltip content="Save changes (⌘S / Ctrl+S)">
      <Button
        disabled={disabled}
        focusableWhenDisabled={focused}
        onBlur={() => setFocused(false)}
        onClick={onSave}
        onFocus={() => setFocused(true)}
        variant={variant}
      >
        {saving ? "Saving…" : "Save"}
      </Button>
    </Tooltip>
  );
}
