import type { ReactNode } from "react";
import { cn } from "../../lib/class-names";

/** What's wrong with one part of a row, straight under it. */
export function FieldProblem({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return <p className={cn("m-0 text-ui text-cms-danger", className)} data-field-error="" id={id}>{children}</p>;
}
