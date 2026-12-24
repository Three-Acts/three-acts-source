import type { WorkspaceCapabilities } from "@three-acts/authoring/agency";
import { canArchiveSites } from "../../cms/agency-client";
import type { ClientSite, ClientWorkspace } from "../../cms/resolve-backend";

/** Rules and wording for managing sites, kept apart from the screens so they can be tested without rendering. */

type Hosting = NonNullable<ClientSite["hosting"]>;

const hostingProviders = { github: "GitHub", vercel: "Vercel", cloudflare: "Cloudflare" };

/** Archiving, renaming, duplicating and shop settings came to the API together, so without one none is offered. */
export function siteManagement(workspace?: Pick<ClientWorkspace, "archivedSites" | "setup"> & { capabilities: WorkspaceCapabilities }): { manage: boolean; duplicate: boolean } {
  const manage = Boolean(workspace?.capabilities.manageSites && canArchiveSites(workspace));
  // Only agency admins duplicate sites, like deleting a workspace.
  return { manage, duplicate: manage && workspace!.setup?.allowed !== false && workspace!.capabilities.delete };
}

/** Setup stopped and Retry can continue it. */
export function needsRetry(site: ClientSite): boolean {
  return site.hosting?.state === "failed" || site.hosting?.state === "reconcile";
}

/** Names the provider only when the API's message under it doesn't. */
export function hostingProblemTitle({ hosting, name }: ClientSite): string {
  const provider = hosting?.problem && hostingProviders[hosting.problem.provider];
  return `Hosting for ${name} ${provider && !hosting.problem?.message.includes(provider) ? `stopped at ${provider}` : "isn’t finished"}`;
}

export const RETRY_FROM_MENU = "Retry setup from the site’s options.";
export const RETRY_BEFORE_OPENING = "Retry setup before you open this site.";

/** Why setup stopped, in the API's words when it says, then what to do unless those words end with it. */
export function hostingProblem({ problem, state, step }: Hosting, advice = RETRY_FROM_MENU): string {
  const cause = problem?.message
    ?? (state === "reconcile" ? "The hosting provider didn’t confirm the last step." : `Setup stopped at the ${step} step.`);
  return /\bretry(ing)?\.$/.test(cause) ? cause : `${cause} ${advice}`;
}

export function archiveSiteCopy(name: string): string {
  return `Nobody can open ${name} in Source while it’s archived. The public website stays online with what was last published, but its forms and checkout stop working. Everything is kept, so you can restore it later.`;
}

/** Client admins only have pricing there. */
export function siteConfigurationTitle(agencyAdmin: boolean): string {
  return agencyAdmin ? "Shop and email" : "Shop pricing";
}

export function duplicateSiteCopy(name: string): string {
  return `Copies the setup of ${name}: collections, features, forms and settings. Form emails go to the same people. Content, media and website addresses aren’t copied.`;
}

export function deleteWorkspaceCopy({ archivedSites, name, sites }: Pick<ClientWorkspace, "archivedSites" | "name" | "sites">): string {
  const archived = archivedSites?.length ?? 0;
  const counts = [
    ...(sites.length ? [`its ${sites.length} ${sites.length === 1 ? "site" : "sites"}`] : []),
    ...(archived ? [`${sites.length ? "" : "its "}${archived} archived ${archived === 1 ? "site" : "sites"}`] : [])
  ];
  const what = counts.length ? `${[name, ...counts.slice(0, -1)].join(", ")} and ${counts.at(-1)} leave` : `${name} leaves`;
  return [
    `${what} the CMS, and everyone in it loses access.`,
    ...(sites.length ? ["The websites stop receiving content, forms and orders from the CMS; their databases and media stay with your hosting."] : []),
    ...(archived ? [`The archived ${archived === 1 ? "site" : "sites"} can’t be restored afterwards.`] : [])
  ].join(" ");
}
