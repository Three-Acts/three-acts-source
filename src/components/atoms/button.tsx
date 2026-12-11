import type { ComponentPropsWithRef, ReactElement } from "react";
import { Button as BaseButton } from "@base-ui/react/button";
import { cn } from "../../lib/class-names";
import { Counter } from "./counter";
import { buttonVariants, type ButtonSize, type ButtonVariant } from "./styles";

type ButtonProps = ComponentPropsWithRef<"button"> & {
  /** A Counter after the label (Figma Show count), e.g. filters applied. Hidden at 0; say it in the label too. */
  count?: number;
  /** Compose the button with a Base UI part, e.g. `<Toolbar.Button />`. */
  render?: ReactElement<Record<string, unknown>>;
  size?: ButtonSize;
  variant?: ButtonVariant;
};

export function Button({ children, className, count, size = "sm", type = "button", variant = "normal", ...props }: ButtonProps) {
  return (
    <BaseButton className={cn(buttonVariants({ size, variant }), className)} type={type} {...props}>
      {children}
      {count ? <Counter value={count} /> : null}
    </BaseButton>
  );
}
