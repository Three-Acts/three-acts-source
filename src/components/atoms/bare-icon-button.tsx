import type { ComponentPropsWithRef, ReactElement } from "react";
import { Button as BaseButton } from "@base-ui/react/button";
import { cn } from "../../lib/class-names";
import { iconButtonVariants } from "./styles";

type BareIconButtonProps = ComponentPropsWithRef<"button"> & {
  /** Compose the button with a Base UI part, e.g. `<Tooltip.Trigger />`. */
  render?: ReactElement<Record<string, unknown>>;
  /** Set false when `render` is not a real <button> (e.g. an anchor) so Base UI adds the button semantics itself. */
  nativeButton?: boolean;
  /** `sm` (28px) by default, the frames' size; `md` (32px) beside a select. */
  size?: "sm" | "md";
};

/** Flat icon-only action for chrome headers (no fill until hover). */
export function BareIconButton({ className, nativeButton = true, size = "sm", type = "button", ...props }: BareIconButtonProps) {
  return (
    <BaseButton
      className={cn(iconButtonVariants({ tone: "bare", size }), className)}
      nativeButton={nativeButton}
      type={nativeButton ? type : undefined}
      {...props}
    />
  );
}
