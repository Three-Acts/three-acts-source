import type { SiteUsage } from "../cms/site-forms";
import { formatFileSize } from "../components/atoms/file-utils";

const count = (value: number) => value.toLocaleString("en");

/** What a site holds, as Settings shows it. A number that didn't arrive has no `value`, and never hides the others. */
export function usageFacts(usage: Partial<Record<keyof SiteUsage, number | null>> | undefined): { label: string; value?: string }[] {
  const fact = (label: string, amount: number | null | undefined, format: (amount: number) => string) =>
    ({ label, value: typeof amount === "number" ? format(amount) : undefined });
  return [
    fact("Items", usage?.records, count),
    fact("Content size", usage?.bytes, formatFileSize),
    fact("Form submissions", usage?.submissions, count)
  ];
}
