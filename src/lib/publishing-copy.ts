import type { SiteDomain, SitePublishing } from "@three-acts/authoring/cms";
import type { ToastOptions } from "../components/atoms/toast";
import { formatDateTime } from "./format";

/**
 * The words of publishing: the toast that follows each publish or rebuild
 * from start to result, and the lines Settings › Publishing derives from the
 * Vercel setup. Kept apart from the components so the copy can be read and
 * tested in one place.
 */
export type PublishToast =
  | { kind: "publishing"; count: number }
  | { kind: "building"; count: number }
  | { kind: "rebuilding"; host: string }
  | { kind: "updated"; count: number; primary: string | null }
  | { kind: "rebuilt"; primary: string | null }
  | { kind: "publish-refused"; count: number; reason: string }
  | { kind: "publish-build-failed" }
  | { kind: "rebuild-failed"; host: string; liveSince: string | null }
  | { kind: "publish-not-set-up" }
  | { kind: "rebuild-not-set-up" }
  | { kind: "not-confirmed" };

const items = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;
const itemsAre = (count: number) => `${items(count)} ${count === 1 ? "is" : "are"}`;
const NOT_CONNECTED = "This site isn’t connected to a Vercel project yet";

/** "Dec 8" for a build from this year, "Dec 8, 2025" otherwise. */
export function shortDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}

/** The address publishing names: the primary domain, else the staging host. */
export function siteHost(info: SitePublishing | null): string {
  const primary = info?.domains.find((domain) => domain.primary)?.name;
  if (primary) return primary;
  return info?.stagingUrl ? info.stagingUrl.replace(/^https?:\/\//, "") : "the site";
}

export function publishToast(state: PublishToast): Omit<ToastOptions, "actions"> {
  switch (state.kind) {
    case "publishing":
      return { tone: "loading", title: `Publishing ${items(state.count)}…`, description: "Then Vercel rebuilds the site. You can keep working." };
    case "building":
      return { tone: "loading", title: "Rebuilding the site…", description: `${itemsAre(state.count)} published. Visitors see them once the rebuild finishes.` };
    case "rebuilding":
      return { tone: "loading", title: `Rebuilding ${state.host}…`, description: "Usually under a minute. You can keep working." };
    case "updated":
      return {
        tone: "success",
        title: "Site updated",
        description: `${itemsAre(state.count)} live on ${state.primary ? `${state.primary} and staging` : "staging"}.`,
        duration: 8000
      };
    case "rebuilt":
      return { tone: "success", title: "Site rebuilt", description: state.primary ? `${state.primary} and staging are up to date.` : "Staging is up to date.", duration: 8000 };
    case "publish-refused":
      return {
        tone: "error",
        emphasis: "tinted",
        title: state.count > 0 ? `Couldn’t publish ${items(state.count)}` : "Couldn’t publish the queue",
        description: `${state.reason.replace(/\.?$/, ".")} Nothing was rebuilt.`
      };
    case "publish-build-failed":
      return { tone: "error", emphasis: "tinted", title: "Published, but the rebuild failed", description: "Visitors still see the last good build. Your changes are saved and published." };
    case "rebuild-failed":
      return {
        tone: "error",
        emphasis: "tinted",
        title: "The rebuild failed",
        description: state.liveSince ? `${state.host} still serves the ${shortDate(state.liveSince)} build. Nothing was lost.` : "Nothing was lost. Try again in a moment."
      };
    case "publish-not-set-up":
      return { tone: "warning", emphasis: "tinted", title: "Published, but no rebuild started", description: `${NOT_CONNECTED}, so visitors won’t see the changes. Ask your agency to finish setup.` };
    case "rebuild-not-set-up":
      return { tone: "warning", emphasis: "tinted", title: "Rebuild isn’t set up", description: `${NOT_CONNECTED}. Ask your agency to finish setup.` };
    case "not-confirmed":
      return { tone: "warning", emphasis: "tinted", title: "Couldn’t confirm the live update", description: "The rebuild started but stopped reporting. Check the site in a few minutes." };
  }
}

/** What a domain row says under the name: its role once valid, what to do until then. */
export function domainNote(domain: SiteDomain): string {
  if (domain.status === "pending") return "Add the DNS record below at your domain provider. It can take a few minutes to update.";
  if (domain.status === "invalid") return "The DNS record doesn’t point to Vercel yet.";
  if (domain.primary) return "Primary domain";
  if (domain.redirectTo) return `Redirects to ${domain.redirectTo}`;
  return "Also serves the site";
}

/** "Dec 8, 2026, 4:12 PM · 14 records, 2 pages". */
export function lastPublishText(lastPublish: SitePublishing["lastPublish"]): string {
  if (!lastPublish) return "Not published yet";
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  return `${formatDateTime(lastPublish.at)} · ${plural(lastPublish.records, "record")}, ${plural(lastPublish.pages, "page")}`;
}
