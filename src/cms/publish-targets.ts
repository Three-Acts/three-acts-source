import { describeCmsError } from "./errors";
import type { CmsBackend, CmsPublishingAdapter, PublishTarget, ReviewedRecord, SiteDeployTrigger, SitePublishing } from "./types";

const sleep = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

type Run = {
  backend: CmsBackend;
  destinations: SitePublishing["destinations"];
  environments?: SitePublishing["environments"];
  targets: PublishTarget[];
  /** An empty array reviews an empty queue. Omit only for an explicit rebuild. */
  reviewed?: ReviewedRecord[];
  /** Limit promotion to the supplied record versions, even if the queue grows. */
  scope?: "selected";
  beforePublish?: () => Promise<unknown>;
  onPublished?: () => void;
  onProgress: (target: PublishTarget, phase: "preparing" | "building") => void;
  wait?: typeof sleep;
};

export type PublicationResult =
  | { ok: true; completed: PublishTarget[] }
  | { ok: false; completed: PublishTarget[]; target: PublishTarget; reason: string; retry: "publish" | "deployment" | null };

async function confirmBuild(publishing: CmsPublishingAdapter, target: PublishTarget, trigger: SiteDeployTrigger, wait: typeof sleep) {
  let id = trigger.deploymentId;
  let failures = 0;
  for (let attempt = 0; attempt < 80 && failures < 3; attempt += 1) {
    await wait(attempt === 0 ? 1200 : 2500);
    try {
      const status = await publishing.deployStatus({
        target, revision: trigger.revision, ...(id ? { id } : { after: trigger.baselineDeploymentId, since: trigger.triggeredAt })
      });
      failures = 0;
      if (status.state === "unconfigured") break;
      if (id && status.id && status.id !== id) break;
      id ??= status.id;
      if (status.state === "ERROR" || status.state === "CANCELED") return "failed";
      if (id && status.state === "READY") return "ready";
    } catch {
      failures += 1;
    }
  }
  return "unconfirmed";
}

/**
 * Each destination has its own content revision, build and status lookup.
 * Stage first so that a failed or inconclusive build cannot promote the queue.
 * A later production publish must still match the original review.
 */
export async function publishTargets(run: Run): Promise<PublicationResult> {
  const { backend, destinations, reviewed } = run;
  const completed: PublishTarget[] = [];
  const targets = (["staging", "production"] as const).filter((target) => run.targets.includes(target));
  if (!targets.length || targets.length !== run.targets.length) throw new Error("Choose one or both destinations.");
  if (run.scope === "selected" && !reviewed?.length) throw new Error("Select at least one change.");
  const retry = reviewed ? "publish" : "deployment";
  const publishing = backend.publishing;
  const unavailable = "The publishing setup changed. Check the destinations and try again.";
  for (const target of targets) {
    if (!publishing || !destinations?.[target]) return { ok: false, completed, target, reason: unavailable, retry };
    run.onProgress(target, "preparing");
    const version = run.environments?.[target]?.version;
    let revision: string | undefined;
    try {
      const current = await publishing.get();
      // Older API versions ignore unknown body keys. Require opt-in before
      // sending any mutation, and never substitute a newly attached domain.
      if (targets.some((key) => !destinations[key] || current.destinations?.[key] !== destinations[key] ||
        (run.scope === "selected" && !run.environments?.[key]?.version) ||
        current.environments?.[key]?.version !== run.environments?.[key]?.version)) {
        return { ok: false, completed, target, reason: unavailable, retry };
      }
      if (reviewed) {
        if (completed.length === 0 && await run.beforePublish?.() === false) {
          throw new Error("Save or resolve the open record before publishing.");
        }
        const result = await backend.data.publishQueued(undefined, reviewed, target, version, run.scope);
        revision = result.revision;
        if (target === "production" && result.published > 0) run.onPublished?.();
      }
    } catch (error) {
      return { ok: false, completed, target, reason: describeCmsError(error), retry };
    }

    run.onProgress(target, "building");
    try {
      const trigger = await publishing.deploy(revision, target, version);
      if (!trigger.triggered) return { ok: false, completed, target, reason: "The build could not start.", retry: "deployment" };
      const status = await confirmBuild(publishing, target, trigger, run.wait ?? sleep);
      if (status === "unconfirmed") {
        return { ok: false, completed, target, reason: "The build may still be running. Check the site in a few minutes.", retry: null };
      }
      if (status === "failed") return { ok: false, completed, target, reason: "The build failed. The previous site is still available.", retry: "deployment" };
    } catch (error) {
      return { ok: false, completed, target, reason: describeCmsError(error), retry: "deployment" };
    }
    completed.push(target);
  }
  return { ok: true, completed };
}
