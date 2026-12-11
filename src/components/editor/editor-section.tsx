import type { ReactNode } from "react";
import { cn } from "../../lib/class-names";
import { Section } from "../atoms";

/**
 * A titled group of fields in a form: a `Section` with a rule under it, as
 * the editor and settings frames draw them. The heading level follows the
 * page outline: settings screens put sections straight under their h1 (the
 * default h2); the record editor nests them under the record title (h2) with
 * `level={3}`.
 */
export function EditorSection({ children, className, level = 2, title }: { children: ReactNode; className?: string; level?: 2 | 3; title: string }) {
  return (
    <Section className={cn("border-b border-cms-line last:border-b-0", className)} level={level} title={title}>
      {children}
    </Section>
  );
}
