import type { NotificationView } from "@three-acts/authoring/agency";

/** What happened, as one sentence: "Daniel Okoye published Journal in Cedar House". */
export function notificationText({ aboutYou, actor, kind, site, workspace }: NotificationView): string {
  switch (kind) {
    case "invitation_accepted":
      return aboutYou ? `${actor.name} accepted your invitation to ${workspace.name}` : `${actor.name} joined ${workspace.name}`;
    case "site_published":
      return `${actor.name} published ${site?.name ?? "a site"} in ${workspace.name}`;
    case "workspace_access_granted":
      return aboutYou ? `${actor.name} added you to ${workspace.name}` : `${actor.name} gave a teammate access to ${workspace.name}`;
    case "site_added":
      return `${actor.name} added the site ${site?.name ?? "a site"} to ${workspace.name}`;
  }
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "Just now", "2 min ago", "1 hr ago", "Yesterday", "2 days ago", then the date. */
export function relativeTime(at: string, now = Date.now()): string {
  const elapsed = Math.max(0, now - Date.parse(at));
  if (elapsed < MINUTE) return "Just now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} hr ago`;
  const days = Math.floor(elapsed / DAY);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(at));
}
