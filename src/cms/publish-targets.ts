import { describeCmsError } from "./errors";
import { checkDeployment, deploymentChecks, type DeploymentCheck, type DeploymentChecks } from "./deployment-checks";
import { isCmsError, type CmsBackend, type CmsPublishingAdapter, type PublishScope, type PublishTarget, type ReportJournalFailures, type ReviewedRecord, type SitePublishing } from "./types";

const sleep = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

type Run = {
  backend: CmsBackend;
  checks?: DeploymentChecks;
  destinations: SitePublishing["destinations"];
  environments?: SitePublishing["environments"];
  targets: PublishTarget[];
  /** An empty array reviews an empty queue. Omit only for an explicit rebuild. */
  reviewed?: ReviewedRecord[];
  /** Limit promotion to the supplied record versions, even if the queue grows. */
  scope?: PublishScope;
  beforePublish?: () => Promise<unknown>;
  onPublished?: () => void;
  onJournalRebuildFailure?: ReportJournalFailures;
  onProgress: (target: PublishTarget, phase: "preparing" | "building") => void;
  wait?: typeof sleep;
};

export type PublicationResult =
  | { ok: true; completed: PublishTarget[] }
  | { ok: false; completed: PublishTarget[]; target: PublishTarget; reason: string; retry: "publish" | "deployment" | null };

async function confirmBuild(publishing: CmsPublishingAdapter, check: DeploymentCheck, checks: DeploymentChecks, wait: typeof sleep) {
  let failures = 0;
  for (let attempt = 0; attempt < 80 && failures < 3; attempt += 1) {
    await wait(attempt === 0 ? 1200 : 2500);
    try {
      const result = await checkDeployment(publishing, check, checks);
      failures = 0;
      if (result !== "pending") return result;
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
  const checks = run.checks ?? deploymentChecks("temporary");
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
    let canPrepare = false;
    try {
      const current = await publishing.get();
      canPrepare = Boolean(current.prepareDeployment);
      // Older API versions ignore unknown body keys. Require opt-in before
      // sending any mutation, and never substitute a newly attached domain.
      if (targets.some((key) => !destinations[key] || current.destinations?.[key] !== destinations[key] ||
        (run.scope && !run.environments?.[key]?.version) ||
        current.environments?.[key]?.version !== run.environments?.[key]?.version)) {
        return { ok: false, completed, target, reason: unavailable, retry };
      }
      if (reviewed) {
        if (completed.length === 0 && await run.beforePublish?.() === false) {
          throw new Error("Save or resolve the open record before publishing.");
        }
        const result = await backend.data.publishQueued(undefined, reviewed, target, version, run.scope);
        revision = result.revision;
        if (result.journalRebuildFailures?.length) run.onJournalRebuildFailure?.(result.journalRebuildFailures);
        if (target === "production" && result.published > 0) run.onPublished?.();
      }
    } catch (error) {
      return { ok: false, completed, target, reason: describeCmsError(error), retry };
    }

    run.onProgress(target, "building");
    let check: DeploymentCheck | undefined;
    try {
      const prepared = canPrepare && publishing.prepareDeploy
        ? await publishing.prepareDeploy(target, revision, version)
        : { triggeredAt: new Date().toISOString(), revision };
      check = {
        target, version, destination: destinations[target], token: crypto.randomUUID(), savedAt: Date.now(),
        triggeredAt: prepared.triggeredAt, revision: prepared.revision
      };
      checks.save(check);
      const trigger = await publishing.deploy(revision, target, version);
      if (!trigger.triggered) {
        checks.update(check, true);
        return { ok: false, completed, target, reason: "The build could not start.", retry: "deployment" };
      }
      const id = [trigger.deploymentId, trigger.jobId].find(value => value && /^dpl_[a-z0-9]{1,120}$/i.test(value));
      check = { ...check, ...(id && { id }), revision: trigger.revision ?? prepared.revision, triggeredAt: trigger.triggeredAt ?? prepared.triggeredAt, baselineDeploymentId: trigger.baselineDeploymentId };
      const status = checks.update(check) ? await confirmBuild(publishing, check, checks, run.wait ?? sleep) : "superseded";
      if (status === "unconfirmed" || status === "superseded") {
        return { ok: false, completed, target, reason: "Check the existing build before starting another.", retry: null };
      }
      if (status === "failed") return { ok: false, completed, target, reason: "The build failed. The previous site is still available.", retry: "deployment" };
    } catch (error) {
      if (check) {
        if (isCmsError(error) && error.status >= 400 && error.status < 500) checks.update(check, true);
        else return { ok: false, completed, target, reason: "The build request lost its connection. Check its status before rebuilding.", retry: null };
      }
      return { ok: false, completed, target, reason: describeCmsError(error), retry: "deployment" };
    }
    completed.push(target);
  }
  return { ok: true, completed };
}
