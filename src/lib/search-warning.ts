import type { CmsRecord } from "../cms/types";

/** What hiding the live site from search means now, and after the next publish. */
export function searchWarning({ liveValues, values }: Pick<CmsRecord, "liveValues" | "values">): string | null {
  const hiddenNow = Boolean(liveValues) && !liveValues?.allowIndexing;
  const hiddenNext = !values.allowIndexing;
  if (hiddenNow && hiddenNext) return "Your live site is hidden from search engines. People won’t find it on Google. Turn this on and publish to show it again.";
  if (hiddenNow) return "Your live site is still hidden from search engines. Publish this change to show it.";
  if (hiddenNext) return "Once you publish, your live site is hidden from search engines and people won’t find it on Google. Anyone with the address can still open it.";
  return null;
}
