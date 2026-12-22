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

/** Why setup stopped, in the API's words when it says. */
export function hostingProblem({ problem, state, step }: Hosting): string {
  if (problem) return problem.message;
  return state === "reconcile"
    ? "The hosting provider didn’t confirm the last step. Choose Retry setup to check it and continue."
    : `Setup stopped at the ${step} step. Choose Retry setup to continue.`;
}

export function archiveSiteCopy(name: string): string {
  return `Nobody can open ${name} in Source while it’s archived. The public website stays online with what was last published, but its forms and checkout stop working. Everything is kept, so you can restore it later.`;
}

/** Client admins only have pricing there. */
export function siteConfigurationTitle(agencyAdmin: boolean): string {
  return agencyAdmin ? "Shop, payments and email" : "Shop pricing";
}

export function duplicateSiteCopy(name: string): string {
  return `Copies the setup of ${name}: collections, features, forms and settings. Form emails go to the same people. Content, media, website addresses and saved keys aren’t copied. An email sender that has its own key isn’t copied either.`;
}
