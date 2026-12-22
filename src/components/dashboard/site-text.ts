import type { ClientSite } from "../../cms/resolve-backend";

/** Wording for managing sites, kept apart from the screens so it can be tested without rendering. */

type Hosting = NonNullable<ClientSite["hosting"]>;

const hostingProviders = { github: "GitHub", vercel: "Vercel", cloudflare: "Cloudflare" };

/** Setup stopped and Retry can continue it. */
export function needsRetry(site: ClientSite): boolean {
  return site.hosting?.state === "failed" || site.hosting?.state === "reconcile";
}

export function hostingProblemTitle({ hosting, name }: ClientSite): string {
  return `Hosting for ${name} ${hosting?.problem ? `stopped at ${hostingProviders[hosting.problem.provider]}` : "isn’t finished"}`;
}

/** Why setup stopped, in the API's words when it says. */
export function hostingProblem({ problem, state, step }: Hosting): string {
  if (problem) return problem.message;
  return state === "reconcile"
    ? "The hosting provider didn’t confirm the last step. Choose Retry setup to check it and continue."
    : `Setup stopped at the ${step} step. Choose Retry setup to continue.`;
}
