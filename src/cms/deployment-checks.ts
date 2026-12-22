import type { CmsPublishingAdapter, PublishTarget, SiteDeployTrigger } from "./types";

export type DeploymentCheck = Pick<SiteDeployTrigger, "triggeredAt" | "baselineDeploymentId" | "revision"> & {
  token: string;
  target: PublishTarget;
  destination: string;
  version?: string;
  id?: string;
  savedAt: number;
};

export const expiredCheck = (check: DeploymentCheck) => Date.now() - check.savedAt > 86_400_000;

function storedCheck(value: string, target: PublishTarget, destination: string): DeploymentCheck | undefined {
  try {
    const entry = JSON.parse(value);
    const optionalId = (id: unknown) => id === undefined || (typeof id === "string" && /^dpl_[a-z0-9]{1,120}$/i.test(id));
    if (entry?.target !== target || entry.destination !== destination || typeof entry.token !== "string" || !entry.token ||
        (entry.version !== undefined && typeof entry.version !== "string") ||
        !Number.isSafeInteger(entry.savedAt) || entry.savedAt > Date.now() + 60_000 ||
        typeof entry.triggeredAt !== "string" || !Number.isFinite(Date.parse(entry.triggeredAt)) ||
        !optionalId(entry.id) || (entry.baselineDeploymentId !== undefined &&
          (typeof entry.baselineDeploymentId !== "string" || !/^[a-z0-9_-]{1,128}$/i.test(entry.baselineDeploymentId))) ||
        (entry.revision !== undefined && (typeof entry.revision !== "string" || !/^[a-z0-9-]{1,128}$/i.test(entry.revision)))) return;
    return entry;
  } catch {
    return;
  }
}

/** One outstanding trigger per site and address. A delayed poll cannot replace a newer run. */
export function deploymentChecks(scope: string, storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">) {
  const memory = new Map<string, string>();
  const key = (target: PublishTarget, destination: string) => `three-acts:deployment:${scope}:${target}:${destination}`;
  function read(target: PublishTarget, destination: string) {
    const name = key(target, destination);
    let value = memory.get(name);
    try {
      if (storage) value = storage.getItem(name) ?? undefined;
    } catch {
      storage = undefined;
    }
    return value ? storedCheck(value, target, destination) : undefined;
  }
  function save(check: DeploymentCheck, remove = false) {
    const name = key(check.target, check.destination);
    const value = JSON.stringify(check);
    if (remove) memory.delete(name);
    else memory.set(name, value);
    try {
      if (remove) storage?.removeItem(name);
      else storage?.setItem(name, value);
    } catch {
      storage = undefined;
    }
  }
  function update(check: DeploymentCheck, remove = false) {
    if (read(check.target, check.destination)?.token !== check.token) return false;
    save(check, remove);
    return true;
  }
  return { read, save, update };
}

export type DeploymentChecks = ReturnType<typeof deploymentChecks>;

/** A manual check makes just one status request. It cannot publish, trigger or advance the queue. */
export async function checkDeployment(publishing: CmsPublishingAdapter, check: DeploymentCheck, checks: DeploymentChecks) {
  const { target, revision, id, baselineDeploymentId: after, triggeredAt: since } = check;
  const status = await publishing.deployStatus({ target, revision, ...(id ? { id } : { after, since }) });
  if (id && status.id !== id) return "unconfirmed";
  if (!id && status.id) check.id = status.id;
  const failed = status.state === "ERROR" || status.state === "CANCELED";
  const ready = status.state === "READY";
  if (!checks.update(check, Boolean(check.id && (failed || ready)))) return "superseded";
  if (check.id && failed) return "failed";
  if (check.id && ready) return "ready";
  if (status.state === "unconfigured" || status.state === "unknown") return "unconfirmed";
  return "pending";
}
