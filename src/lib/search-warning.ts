import type { CmsRecord } from "../cms/types";

/** What hiding the live site from search means now, and after the next publish. */
export function searchWarning({ liveValues, values }: Pick<CmsRecord, "liveValues" | "values">): string | null {
  const hiddenNow = Boolean(liveValues) && !liveValues?.allowIndexing;
  const hiddenNext = !values.allowIndexing;
  if (hiddenNow && hiddenNext) return "People can’t find your live site on Google. Turn this on and publish to show it.";
  if (hiddenNow) return "Still hidden. Publish to show your live site on Google.";
  if (hiddenNext) return "After you publish, people won’t find your live site on Google.";
  return null;
}
