import {
  CmsError,
  dnsRecords,
  domainStatus,
  normalizeDomainName,
  primaryChanges,
  primaryDomain,
  removalChanges,
  stagingStatus
} from "./types";
import type { CmsPublishingAdapter, SiteDeployState, SiteDeployStatus, SitePublishing } from "./types";
import { MOCK_DEPLOY_KEY, mockSetting } from "./mock-faults";

/**
 * The mock's Vercel project: a staging address, two custom domains (the www
 * one redirecting) and one live build from yesterday. A rebuild queues, builds
 * for a few seconds and goes live; `three-acts:mock-deploy` in sessionStorage
 * makes it fail (`error`), never start (`unconfigured`) or stop reporting
 * (`stalled`). Resets on reload, like the rest of the mock.
 */

type MockDomain = { name: string; apexName: string; redirect: string | null; verified: boolean; configured: boolean; addedAt: string };
type MockDeployment = { id: string; createdAt: number; outcome: "READY" | "ERROR" | "stalled"; readyAt?: number };

const STAGING_URL = "https://three-acts-site.vercel.app";
const QUEUED_MS = 900;
const BUILD_MS = 3200;
/** "Check again" finds the DNS updated once a new domain has had this long. */
const PROPAGATION_MS = 30_000;

const delay = <T>(value: T, ms = 300) => new Promise<T>((resolve) => window.setTimeout(() => resolve(value), ms));
const apexOf = (name: string) => name.split(".").slice(-2).join(".");

function yesterdayAt(hours: number, minutes: number): number {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  date.setHours(hours, minutes, 0, 0);
  return date.getTime();
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

/** Whether the mock has a site to rebuild (Settings → Publishing's deploy scenario). */
export function mockDeployConfigured(): boolean {
  return mockSetting(MOCK_DEPLOY_KEY) !== "unconfigured";
}

/**
 * `onLive` runs whenever a lookup reports READY, with the time the live
 * deployment (the newest READY one, which the domains serve) was made: the
 * API collects deleted assets' files then (apps/api/api/deploy-status.ts).
 */
export function createMockPublishing(countPublished: () => { records: number; pages: number }, onLive: (createdAt: number) => void = () => {}): CmsPublishingAdapter {
  const domains: MockDomain[] = [
    { name: "threeacts.dev", apexName: "threeacts.dev", redirect: null, verified: true, configured: true, addedAt: daysAgo(240) },
    { name: "www.threeacts.dev", apexName: "threeacts.dev", redirect: "threeacts.dev", verified: true, configured: true, addedAt: daysAgo(239) }
  ];
  const live = yesterdayAt(16, 12);
  // Newest first, like Vercel's list.
  const deployments: MockDeployment[] = [{ id: "dpl_seed01", createdAt: live - 70_000, outcome: "READY", readyAt: live }];
  let nextId = 2;

  function stateOf(deployment: MockDeployment, now = Date.now()): SiteDeployState {
    const elapsed = now - deployment.createdAt;
    if (elapsed < QUEUED_MS) return "QUEUED";
    if (elapsed < BUILD_MS || deployment.outcome === "stalled") return "BUILDING";
    return deployment.outcome;
  }

  function statusOf(deployment: MockDeployment): SiteDeployStatus {
    const state = stateOf(deployment);
    if (state === "READY" && !deployment.readyAt) deployment.readyAt = deployment.createdAt + BUILD_MS;
    // A stalled build stops reporting once it's building: the API can't say how it ended.
    if (deployment.outcome === "stalled" && state === "BUILDING" && Date.now() - deployment.createdAt >= QUEUED_MS * 2) {
      return { state: "unconfigured", message: "Vercel stopped reporting on this rebuild." };
    }
    return {
      state,
      id: deployment.id,
      url: STAGING_URL,
      createdAt: new Date(deployment.createdAt).toISOString(),
      readyAt: state === "READY" && deployment.readyAt ? new Date(deployment.readyAt).toISOString() : undefined
    };
  }

  function snapshot(): SitePublishing {
    const now = Date.now();
    const primary = primaryDomain(domains.map(({ addedAt, name, redirect }) => ({ name, redirect, addedAt })));
    const states = deployments.map((deployment) => ({ deployment, state: stateOf(deployment, now) }));
    const liveBuild = states.find(({ state }) => state === "READY");
    const readyAt = liveBuild ? (liveBuild.deployment.readyAt ?? liveBuild.deployment.createdAt + BUILD_MS) : null;
    return {
      connected: true,
      rebuild: mockDeployConfigured(),
      stagingUrl: STAGING_URL,
      status: stagingStatus(states.map(({ state }) => ({ state }))),
      lastPublish: readyAt ? { at: new Date(readyAt).toISOString(), ...countPublished() } : null,
      domains: domains.map((domain) => {
        const misconfigured = !domain.configured;
        const status = domainStatus({ verified: domain.verified, misconfigured, addedAt: domain.addedAt }, now);
        return {
          name: domain.name,
          primary: domain.name === primary,
          redirectTo: domain.redirect,
          status,
          records: status === "valid" ? [] : dnsRecords({ name: domain.name, apexName: domain.apexName, verified: domain.verified, misconfigured }),
          addedAt: domain.addedAt
        };
      })
    };
  }

  function find(name: string): MockDomain {
    const domain = domains.find((candidate) => candidate.name === name);
    if (!domain) throw new CmsError("not_found", `${name} isn’t one of this site’s domains.`);
    return domain;
  }

  function applyRedirects(changes: Array<{ name: string; redirect: string | null }>) {
    for (const change of changes) find(change.name).redirect = change.redirect;
  }

  return {
    async get() {
      return delay(snapshot());
    },

    async addDomain(input: string) {
      const name = normalizeDomainName(input);
      if (domains.some((domain) => domain.name === name)) throw new CmsError("conflict", `${name} is already one of this site’s domains.`);
      domains.push({ name, apexName: apexOf(name), redirect: null, verified: true, configured: false, addedAt: new Date().toISOString() });
      return delay(snapshot(), 500);
    },

    async domainAction(name, action) {
      const domain = find(name);
      if (action === "verify") {
        if (Date.now() - Date.parse(domain.addedAt) >= PROPAGATION_MS) domain.configured = true;
        return delay(snapshot(), 700);
      }
      const current = snapshot().domains.find((candidate) => candidate.name === name);
      if (current?.status !== "valid") throw new CmsError("validation", `${name} doesn’t point to Vercel yet, so it can’t be the primary domain.`);
      applyRedirects(primaryChanges(domains.map(({ addedAt, name: domainName, redirect }) => ({ name: domainName, redirect, addedAt })), name));
      return delay(snapshot(), 400);
    },

    async removeDomain(name) {
      find(name);
      applyRedirects(removalChanges(domains.map(({ addedAt, name: domainName, redirect }) => ({ name: domainName, redirect, addedAt })), name));
      domains.splice(domains.findIndex((domain) => domain.name === name), 1);
      return delay(snapshot(), 400);
    },

    async deploy() {
      const triggeredAt = new Date().toISOString();
      const scenario = mockSetting(MOCK_DEPLOY_KEY);
      if (!mockDeployConfigured()) {
        return delay({ triggered: false, state: "unconfigured" as const, triggeredAt, message: "Set VERCEL_DEPLOY_HOOK_URL to enable publishing." });
      }
      const baselineDeploymentId = deployments[0]?.id;
      deployments.unshift({
        id: `dpl_mock${String(nextId++).padStart(2, "0")}`,
        createdAt: Date.now(),
        outcome: scenario === "error" ? "ERROR" : scenario === "stalled" ? "stalled" : "READY"
      });
      return delay({ triggered: true, state: "pending" as const, baselineDeploymentId, triggeredAt });
    },

    async deployStatus(query) {
      const deployment = query.id
        ? deployments.find(({ id }) => id === query.id)
        : deployments.find(({ createdAt, id }) => id !== query.after && (!query.since || createdAt >= Date.parse(query.since)));
      if (!deployment) return delay<SiteDeployStatus>(query.id ? { state: "unknown", message: "No such deployment." } : { state: "pending", message: "Waiting for the new deployment to register." }, 200);
      const status = statusOf(deployment);
      const live = deployments.find((candidate) => stateOf(candidate) === "READY");
      if (status.state === "READY" && live) onLive(live.createdAt);
      return delay(status, 200);
    }
  };
}
