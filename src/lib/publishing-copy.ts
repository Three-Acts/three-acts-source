import type { PublishTarget, SiteDomain, SitePublishing } from "../cms/types";
import type { ToastOptions } from "../components/atoms/toast";
import { formatDateTime } from "./format";

/**
 * The words of publishing: the toast that follows each publish or rebuild
 * from start to result, and the lines Settings › Publishing derives from the
 * Vercel setup. Kept apart from the components so the copy can be read and
 * tested in one place.
 */
export const launchCopyNotice = "The main site shows content bundled with the website code. Your first CMS publish to Production replaces that content.";

export type PublishToast =
  | { kind: "starting"; mode: "publish" | "rebuild" }
  | { kind: "preparing" | "building"; target: PublishTarget }
  | { kind: "preview-building" | "preview-ready" }
  | { kind: "preview-failed"; reason: string; unconfirmed: boolean }
  | { kind: "success"; count: number; targets: PublishTarget[] }
  | { kind: "failure"; target: PublishTarget; reason: string; completed: PublishTarget[]; unconfirmed: boolean };

const targetName = (target: PublishTarget) => target === "staging" ? "Staging" : "Production";

/** "Dec 8" for a build from this year, "Dec 8, 2025" otherwise. */
export function shortDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}

export function publishToast(state: PublishToast): Omit<ToastOptions, "actions"> {
  switch (state.kind) {
    case "starting":
      return { tone: "loading", title: state.mode === "publish" ? "Publishing…" : "Rebuilding…" };
    case "preparing":
      return { tone: "loading", title: `Preparing ${targetName(state.target)}…` };
    case "building":
      return { tone: "loading", title: `Building ${targetName(state.target)}…` };
    case "preview-building":
      return { tone: "loading", title: "Building the preview…", description: "This takes about a minute. You can keep working." };
    case "preview-ready":
      return { tone: "success", title: "Your preview is ready", description: "Anyone with the link can open it." };
    case "preview-failed":
      return {
        tone: state.unconfirmed ? "warning" : "error", emphasis: "tinted",
        title: state.unconfirmed ? "Couldn’t confirm the preview" : "Couldn’t build the preview", description: state.reason
      };
    case "success": {
      const destinations = state.targets.map(targetName).join(" and ");
      const items = state.count === 1 ? "1 item is" : `${state.count} items are`;
      return {
        tone: "success",
        title: state.count ? "Site updated" : "Site rebuilt",
        description: state.count
          ? `${items} live on ${destinations}.`
          : `${destinations} ${state.targets.length === 1 ? "is" : "are"} up to date.`,
        duration: 8000
      };
    }
    case "failure":
      return {
        tone: state.unconfirmed ? "warning" : "error",
        emphasis: "tinted",
        title: `${state.unconfirmed ? "Couldn’t confirm" : "Couldn’t update"} ${targetName(state.target)}`,
        description: state.completed.length ? `${state.completed.map(targetName).join(" and ")} updated. ${state.reason}` : state.reason
      };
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

type Settings = SitePublishing["domainSettings"];

export function verificationStep(settings: Settings, origin: string) {
  if (settings?.verificationOrigin === undefined || settings.verificationOrigin === origin) return;
  return `Production publish requires verification for the new domain. Set this site’s PUBLISH_VERIFY_ORIGIN to ${origin}. ${settings.verificationOrigin ? `It currently uses ${settings.verificationOrigin}.` : "No valid origin is configured."}`;
}

export function primaryImpact(info: SitePublishing, domain: SiteDomain) {
  const previous = info.domains.find((entry) => entry.primary);
  const origin = "https://" + domain.name;
  const settings = info.domainSettings;
  return [
    previous ? `${previous.name} will redirect to ${domain.name}.` : `${domain.name} will become the website address.`,
    verificationStep(settings, origin),
    settings?.verificationOrigin !== undefined && `Check that Web’s VITE_SITE_URL uses ${settings.canonicalOverride ?? origin} before rebuilding.`
  ].filter(Boolean).join(" ");
}

export function removalImpact(settings: Settings, name: string) {
  const origin = "https://" + name;
  const dependent = [
    settings?.verificationOrigin === origin && "PUBLISH_VERIFY_ORIGIN",
    settings?.paymentReturnOrigin === origin && "PAYMENT_RETURN_ORIGIN",
    settings?.canonicalOverride === origin && "PUBLISH_CANONICAL_ORIGIN"
  ].filter(Boolean);
  return [
    dependent.length && `${dependent.join(" and ")} ${dependent.length === 1 ? "uses" : "use"} this address. Check the settings first.`,
    settings?.siteUrl === origin && !settings.paymentReturnOrigin && "Checkout returns follow the workspace address.",
    "Check any external callbacks before removing this domain."
  ].filter(Boolean).join(" ");
}
