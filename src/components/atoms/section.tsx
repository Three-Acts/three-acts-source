import { createContext, use, type ComponentPropsWithRef, type ReactNode } from "react";
import { cn } from "../../lib/class-names";
import { eyebrowClass } from "./styles";

export type SectionProps = Omit<ComponentPropsWithRef<"section">, "title"> & {
  /**
   * On (the default) pads 16 on every side, for sections stacked full width in
   * a pane (a submission, a person). Off has no padding and an 8px gap under
   * the heading, for a section inside an already padded body (asset details).
   */
  inset?: boolean;
  /** Follows the page outline: h2 under a pane or page title, h3 under an h2. */
  level?: 2 | 3;
  title: ReactNode;
};

/** A titled block in a pane or form: the eyebrow heading, then its content. */
export function Section({ children, className, inset = true, level = 2, title, ...props }: SectionProps) {
  const Heading = level === 3 ? "h3" : "h2";
  return (
    <section className={cn(inset && "p-4", className) || undefined} {...props}>
      <Heading className={cn(eyebrowClass, inset ? "mb-4" : "mb-2")}>{title}</Heading>
      {children}
    </section>
  );
}

type DetailLayout = "wide" | "compact";

const DetailLayoutContext = createContext<DetailLayout>("wide");

/**
 * Label and value rows. Wide puts labels in a 180px column, for full-width
 * panes; compact puts the label left and the value right, for narrow sidebars.
 */
export function DetailList({ children, className, layout = "wide" }: { children: ReactNode; className?: string; layout?: DetailLayout }) {
  return (
    <DetailLayoutContext value={layout}>
      <dl className={cn("m-0 grid text-ui", layout === "wide" ? "gap-2.5" : "gap-2", className)}>{children}</dl>
    </DetailLayoutContext>
  );
}

/**
 * One label and value in a `DetailList`. The value can be text, a badge, a
 * file chip or a link; the label sits at its top, as Figma draws it.
 */
export function DetailRow({ children, label }: { children: ReactNode; label: ReactNode }) {
  const wide = use(DetailLayoutContext) === "wide";
  return (
    <div className={wide ? "grid grid-cols-[11.25rem_minmax(0,1fr)] items-start gap-4" : "flex items-start justify-between gap-4"}>
      <dt className={cn("text-cms-muted", !wide && "shrink-0")}>{label}</dt>
      <dd className={cn("m-0 min-w-0 break-words text-cms-text", !wide && "text-right")}>{children}</dd>
    </div>
  );
}
