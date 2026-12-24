import {
  CmsError,
  dnsRecords,
  domainStatus,
  normalizeDomainName,
  primaryDomain,
  removalChanges,
  stagingStatus
} from "./types";
import type { CmsPublishingAdapter, PublishTarget, PublishingEnvironment, SiteDeployState, SiteDeployStatus, SitePublishing } from "./types";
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

const BRANCHES = ["main", "staging", "feature/new-navigation", "release/winter"];
const QUEUED_MS = 900;
const BUILD_MS = 3200;
/** "Check again" finds the DNS updated once a new domain has had this long. */
const PROPAGATION_MS = 5_000;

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
 * API collects deleted assets' files when deployment is confirmed.
 */
export function createMockPublishing(countPublished: () => { records: number; pages: number }, onLive: (createdAt: number) => void = () => {}): CmsPublishingAdapter {
  const alias = (name: string): MockDomain => ({
    name, apexName: "vercel.app", redirect: null, verified: true, configured: true, addedAt: daysAgo(365)
  });
  const branches = { staging: "staging", production: "main" };
  const projects: Record<PublishTarget, MockDomain[]> = {
    staging: [alias("three-acts-site.vercel.app")],
    production: [
      alias("three-acts-production.vercel.app"),
      { name: "threeacts.dev", apexName: "threeacts.dev", redirect: null, verified: true, configured: true, addedAt: daysAgo(240) },
      { name: "www.threeacts.dev", apexName: "threeacts.dev", redirect: "threeacts.dev", verified: true, configured: true, addedAt: daysAgo(239) }
    ]
  };
  const live = yesterdayAt(16, 12);
  // Newest first, like Vercel's list.
  const deployments: Record<"staging" | "production", MockDeployment[]> = {
    staging: [{ id: "dpl_stage01", createdAt: live - 70_000, outcome: "READY", readyAt: live }],
    production: [{ id: "dpl_seed01", createdAt: live - 70_000, outcome: "READY", readyAt: live }]
  };
  let nextId = 2;

  function stateOf(deployment: MockDeployment, now = Date.now()): SiteDeployState {
    const elapsed = now - deployment.createdAt;
    if (elapsed < QUEUED_MS) return "QUEUED";
    if (elapsed < BUILD_MS || deployment.outcome === "stalled") return "BUILDING";
    return deployment.outcome;
  }

  function statusOf(deployment: MockDeployment, url?: string): SiteDeployStatus {
    const state = stateOf(deployment);
    if (state === "READY" && !deployment.readyAt) deployment.readyAt = deployment.createdAt + BUILD_MS;
    // A stalled build stops reporting once it's building: the API can't say how it ended.
    if (deployment.outcome === "stalled" && state === "BUILDING" && Date.now() - deployment.createdAt >= QUEUED_MS * 2) {
      return { state: "unconfigured", message: "Vercel stopped reporting on this rebuild." };
    }
    return {
      state,
      id: deployment.id,
      url,
      createdAt: new Date(deployment.createdAt).toISOString(),
      readyAt: state === "READY" && deployment.readyAt ? new Date(deployment.readyAt).toISOString() : undefined
    };
  }

  function environment(target: PublishTarget): PublishingEnvironment {
    const domains = projects[target];
    const valid = domains.filter((domain) => domain.verified && domain.configured);
    const primary = primaryDomain(valid.filter(({ name, redirect }) =>
      redirect || !name.endsWith(".vercel.app") || domains.some((other) => other.redirect === name))) ?? primaryDomain(valid);
    return {
      repository: "three-acts/website",
      branch: branches[target],
      version: JSON.stringify([target, primary, branches[target]]),
      domains: domains.map((domain) => {
        const misconfigured = !domain.configured;
        const status = domainStatus({ verified: domain.verified, misconfigured, addedAt: domain.addedAt });
        return {
          name: domain.name, primary: domain.name === primary, redirectTo: domain.redirect, status,
          records: status === "valid" ? [] : dnsRecords({
            name: domain.name, apexName: domain.apexName, verified: domain.verified, misconfigured,
            recommendedIps: ["192.0.2.1"], recommendedCname: "cname.vercel-dns.com"
          }),
          addedAt: domain.addedAt
        };
      })
    };
  }

  function snapshot(): SitePublishing {
    const now = Date.now();
    const staging = environment("staging");
    const production = environment("production");
    const address = (project: PublishingEnvironment) => {
      const domain = project.domains.find((entry) => entry.primary);
      return domain && mockDeployConfigured() ? "https://" + domain.name : null;
    };
    const states = deployments.production.map((deployment) => ({ deployment, state: stateOf(deployment, now) }));
    const liveBuild = states.find(({ state }) => state === "READY");
    const readyAt = liveBuild ? (liveBuild.deployment.readyAt ?? liveBuild.deployment.createdAt + BUILD_MS) : null;
    return {
      connected: true,
      rebuild: mockDeployConfigured(),
      stagingUrl: address(staging),
      environments: { staging, production },
      destinations: { staging: address(staging), production: address(production) },
      status: stagingStatus(states.map(({ state }) => ({ state }))),
      lastPublish: readyAt ? { at: new Date(readyAt).toISOString(), ...countPublished() } : null,
      domains: production.domains.filter(({ name }) => !name.endsWith(".vercel.app"))
    };
  }

  function find(target: PublishTarget, name: string): MockDomain {
    const domain = projects[target].find((candidate) => candidate.name === name);
    if (!domain) throw new CmsError("not_found", `${name} isn’t one of this project’s domains.`);
    return domain;
  }

  return {
    async get() {
      return delay(snapshot());
    },

    async branches() {
      return delay([...BRANCHES]);
    },

    async setBranch(target, branch, version) {
      if (environment(target).version !== version) throw new CmsError("conflict", "Refresh and choose a branch again.");
      if (!BRANCHES.includes(branch)) throw new CmsError("validation", "Choose an existing GitHub branch.");
      branches[target] = branch;
      return delay(snapshot());
    },

    async addDomain(input, target = "production") {
      const name = normalizeDomainName(input);
      if (Object.values(projects).some((domains) => domains.some((domain) => domain.name === name))) {
        throw new CmsError("conflict", `${name} is already connected to a project.`);
      }
      projects[target].push({ name, apexName: apexOf(name), redirect: null, verified: true, configured: false, addedAt: new Date().toISOString() });
      return delay(snapshot(), 500);
    },

    async domainAction(name, action, target = "production") {
      const domain = find(target, name);
      if (action === "verify") {
        if (Date.now() - Date.parse(domain.addedAt) >= PROPAGATION_MS) domain.configured = true;
        return delay(snapshot(), 700);
      }
      if (!domain.configured || !domain.verified) throw new CmsError("validation", `${name} doesn’t point to Vercel yet, so it can’t be the primary domain.`);
      const previous = environment(target).domains.find((entry) => entry.primary);
      domain.redirect = null;
      if (previous && previous.name !== name) {
        for (const entry of projects[target]) {
          if (entry.redirect === previous.name || entry.name === previous.name) entry.redirect = name;
        }
      }
      return delay(snapshot(), 400);
    },

    async removeDomain(name, target = "production") {
      const domains = projects[target];
      const domain = find(target, name);
      if (name.endsWith(".vercel.app")) throw new CmsError("validation", "Vercel manages this domain.");
      for (const change of removalChanges(domains, name)) find(target, change.name).redirect = change.redirect;
      domains.splice(domains.indexOf(domain), 1);
      return delay(snapshot(), 400);
    },

    async deploy(_revision, target = "production", version) {
      if (version && version !== environment(target).version) throw new CmsError("conflict", "Review the publishing setup again.");
      const triggeredAt = new Date().toISOString();
      const scenario = mockSetting(MOCK_DEPLOY_KEY);
      if (!mockDeployConfigured()) {
        return delay({ triggered: false, state: "unconfigured" as const, triggeredAt, message: "Set VERCEL_DEPLOY_HOOK_URL to enable publishing." });
      }
      const baselineDeploymentId = deployments[target][0]?.id;
      deployments[target].unshift({
        id: `dpl_mock${String(nextId++).padStart(2, "0")}`,
        createdAt: Date.now(),
        outcome: scenario === "error" ? "ERROR" : scenario === "stalled" ? "stalled" : "READY"
      });
      return delay({ triggered: true, state: "pending" as const, baselineDeploymentId, triggeredAt });
    },

    async deployStatus(query) {
      const target = query.target ?? "production";
      const builds = deployments[target];
      const deployment = query.id
        ? builds.find(({ id }) => id === query.id)
        : builds.find(({ createdAt, id }) => id !== query.after && (!query.since || createdAt >= Date.parse(query.since)));
      if (!deployment) return delay<SiteDeployStatus>(query.id ? { state: "unknown", message: "No such deployment." } : { state: "pending", message: "Waiting for the new deployment to register." }, 200);
      const status = statusOf(deployment, snapshot().destinations?.[target] ?? undefined);
      const live = builds.find((candidate) => stateOf(candidate) === "READY");
      if (target === "production" && status.state === "READY" && live) onLive(live.createdAt);
      return delay(status, 200);
    }
  };
}
