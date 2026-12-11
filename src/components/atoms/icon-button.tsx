import type { ButtonHTMLAttributes, ReactElement } from "react";
import { Button as BaseButton } from "@base-ui/react/button";
import { cn } from "../../lib/class-names";
import { iconButtonVariants } from "./styles";

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Compose the button with a Base UI part, e.g. `<Toolbar.Button />`. */
  render?: ReactElement<Record<string, unknown>>;
  /** `sm` (28px), the frames' size, matches buttons and text inputs; `md` (32px) a select. */
  size?: "sm" | "md";
};

/** Icon-only action that sits raised off the panel, at button and input height by default. */
export function IconButton({ className, size = "sm", type = "button", ...props }: IconButtonProps) {
  return <BaseButton className={cn(iconButtonVariants({ tone: "raised", size }), className)} type={type} {...props} />;
}
