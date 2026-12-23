import type { MembersView } from "@three-acts/authoring/agency";
import type { PublishedVersion } from "../cms/site-history";
import { formatDateTime } from "./format";

/** When a version went out: what someone picks it by. Several can share a day. */
export const versionDay = (publishedAt: string) => formatDateTime(publishedAt);

export function versionEvent({ event, restoredFrom }: Pick<PublishedVersion, "event" | "restoredFrom">): string {
  switch (event) {
    case "staging": return "Published to staging";
    case "scheduled": return "Scheduled publish";
    case "automatic": return "Automatic publish";
    case "restored": return restoredFrom ? `Restored from ${versionDay(restoredFrom)}` : "Restored";
    default: return "Published to production";
  }
}

/** Who published. Empty until the site's people load, and when they can't. */
export function versionActor({ actor, event }: Pick<PublishedVersion, "actor" | "event">, people: Pick<MembersView, "members" | "agencyAdmins"> | undefined): string {
  if (event === "automatic" || !actor) return "Source";
  if (!people) return "";
  return [...people.members, ...people.agencyAdmins].find(({ id }) => id === actor)?.name ?? "Former member";
}
