import type { ComponentPropsWithoutRef, ComponentPropsWithRef, ReactNode } from "react";
import { Search } from "lucide-react";
import { Input as BaseInput } from "@base-ui/react/input";
import { cn } from "../../lib/class-names";
import { frameInputClass, inputFrameClass, inputVariants } from "./styles";

type InputProps = Omit<ComponentPropsWithoutRef<typeof BaseInput>, "className"> & {
  className?: string;
  /** Identifiers and slugs are scanned character by character, so set them in mono. */
  mono?: boolean;
  /**
   * Content inside the field's border before the text: an icon, or a control
   * such as a menu trigger. `type="search"` gets a search glyph.
   */
  leading?: ReactNode;
  /** Content inside the field's border after the text, e.g. a toggle. */
  trailing?: ReactNode;
  /** Classes for the shared border when `leading`/`trailing` are present (sizing, padding). */
  frameClassName?: string;
  /** Marks the field invalid when the error comes from outside a Base UI Field. */
  invalid?: boolean;
};

/**
 * The one text field, bare: no label, help or error of its own. Put it in a
 * `FormField` for those, as with every other control. A search box is this
 * input with `type="search"`: the same frame, focus ring and invalid border,
 * plus a leading search glyph. Adornments sit inside the border, so the field
 * still reads as one control.
 */
export function Input({ className, frameClassName, invalid, leading, mono, trailing, ...props }: InputProps) {
  const start = leading ?? (props.type === "search" ? <Search aria-hidden="true" className="shrink-0 text-cms-subtle" size={13} /> : null);

  if (!start && !trailing) {
    return <BaseInput aria-invalid={invalid || undefined} className={cn(inputVariants(), "h-control-sm", mono && "font-mono tabular-nums", className)} {...props} />;
  }

  return (
    <InputFrame className={frameClassName} invalid={invalid}>
      {start}
      <FrameInput aria-invalid={invalid || undefined} className={cn(mono && "font-mono tabular-nums", className)} {...props} />
      {trailing}
    </InputFrame>
  );
}

/**
 * The input's border, fill and focus ring as a container, for composites that
 * put more than text inside one field (the link control's type menu, picker
 * and new-tab toggle). Pair with `FrameInput` for the text itself.
 */
export function InputFrame({ className, invalid, ...props }: ComponentPropsWithRef<"div"> & { invalid?: boolean }) {
  return <div className={cn(inputFrameClass, className)} data-invalid={invalid ? "" : undefined} {...props} />;
}

/** The bare text input inside an `InputFrame`: the frame draws its border and ring. */
export function FrameInput({ className, ...props }: Omit<ComponentPropsWithoutRef<typeof BaseInput>, "className"> & { className?: string }) {
  return <BaseInput className={cn(frameInputClass, className)} {...props} />;
}
