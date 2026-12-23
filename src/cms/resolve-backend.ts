import type { SiteView, WorkspaceView } from "@three-acts/authoring/agency";
import { ApiRequestError, SITE_FEATURES, siteApiPaths, type SiteFeature, type SiteFeaturesResponse } from "@three-acts/sdk";
import { createAuthClient } from "@three-acts/sdk/auth";
import type { ApiFetch, AuthClient, Session } from "@three-acts/sdk/auth";
import { apiFetch, createSiteApiFetch } from "../lib/api-client";
import { mockAuthClient } from "../auth/mock-auth-client";
import { sessionStore } from "../auth/session-store";
import { createRestAgencyClient, type AgencyClient } from "./agency-client";
import { lazyMockCmsBackend } from "./lazy-mock-backend";
import { createMockAgencyClient } from "./mock-agency";
import { createRestCmsBackend } from "./rest-backend";
import { describeAccountError } from "./errors";
import type { CmsBackend } from "./types";

export type ClientSite = {
  hosting?: {
    state: "working" | "failed" | "ready" | "reconcile"; step: string; repository?: string;
    visibility: "public" | "private"; stagingUrl?: string; productionUrl?: string;
    /** Why setup stopped. Agency admins only. */
    problem?: { provider: "github" | "vercel" | "cloudflare"; message: string };
  };
  slug: string;
  name: string;
  siteUrl?: string;
  previewImageUrl?: string;
  projectKey?: SiteView["projectKey"];
};

export type ClientWorkspace = {
  setup?: { allowed: boolean; org: string; visibility: "public" | "private" };
  /** Immutable identity: the API's `X-Workspace` header, storage and environment names. */
  key: string;
  /** The workspace's address in CMS links. Agency admins can change it. */
  slug: string;
  name: string;
  sites: ClientSite[];
  /** Newest first. Only for people who can manage sites. `archivedBy` is a name; older APIs leave it and the address out. */
  archivedSites?: { slug: string; name: string; siteUrl?: string; archivedAt: string; archivedBy?: string }[];
  /** Missing when the connected API predates project management. */
  projects?: WorkspaceView["projects"];
};

type WorkspaceSummary = Omit<ClientWorkspace, "sites" | "key"> & {
  key?: string;
  sites?: ClientSite[];
  siteUrl?: string;
  previewImageUrl?: string;
};

type WorkspaceConnection = {
  backend: CmsBackend;
  apiFetch: ApiFetch;
  loadFeatures: (signal: AbortSignal) => Promise<CmsSiteFeatures>;
};

export type CmsSiteFeatures = Omit<SiteFeaturesResponse, "features"> & { features: readonly SiteFeature[] };

async function loadSiteFeatures(api: ApiFetch, signal: AbortSignal): Promise<CmsSiteFeatures> {
  try {
    const { features, managesShopAccounts, managesAnalytics, operations } = await api<SiteFeaturesResponse>(siteApiPaths.features(), { signal });
    if (!Array.isArray(features)) throw new Error("The API returned invalid site capabilities.");
    if (managesShopAccounts !== undefined && typeof managesShopAccounts !== "boolean") {
      throw new Error("The API returned an invalid account management capability.");
    }
    if (managesAnalytics !== undefined && typeof managesAnalytics !== "boolean") {
      throw new Error("The API returned an invalid analytics management capability.");
    }
    if (operations !== undefined && typeof operations !== "boolean") {
      throw new Error("The API returned an invalid operations capability.");
    }
    return { features: SITE_FEATURES.filter((feature) => features.includes(feature)), managesShopAccounts, managesAnalytics, operations };
  } catch (error) {
    // Older hosted deployments can return a platform 404 outside the API envelope.
    if (error instanceof ApiRequestError && error.status === 404 &&
      (error.code === "not_found" || error.kind === "unreadable")) return { features: SITE_FEATURES };
    throw error;
  }
}

/**
 * Everything the CMS talks to. Both modes open the workspace dashboard:
 * `rest` against the API, `mock` against the sample agency in memory, where
 * every site shares the one mock dataset.
 */
export type ResolvedCmsBackend = {
  mode: "rest" | "mock";
  authClient: AuthClient;
  /** Signs in with a session the API issued outside sign-in, e.g. on accepting an invitation. */
  adoptSession: (session: Session) => void;
  agency: AgencyClient;
  listWorkspaces: (signal: AbortSignal) => Promise<ClientWorkspace[]>;
  openSite: (workspace: Pick<ClientWorkspace, "key">, site: Pick<ClientSite, "slug">, editorId: string) => WorkspaceConnection;
};

const toClientWorkspace = ({ key, slug, name, sites, projects, siteUrl, previewImageUrl }: WorkspaceSummary): ClientWorkspace => ({
  key: key ?? slug,
  slug,
  name,
  projects,
  // Older APIs expose the main site directly on each workspace.
  sites: sites ?? [{ slug: "main", name: "Main website", siteUrl, previewImageUrl }]
});

/** The sign-in form shows a failure's message as it is, so it has to be plain before it gets there. */
export function plainSignIn(client: AuthClient): AuthClient {
  return {
    ...client,
    signIn: (credentials) => client.signIn(credentials).catch((error: unknown) => { throw new Error(describeAccountError(error)); })
  };
}

/** Auth and workspace discovery share an unscoped client. Editing uses a new client for each site. */
export function resolveCmsBackend(): ResolvedCmsBackend {
  const value = import.meta.env.VITE_CMS_BACKEND;

  if (value === "rest") {
    return {
      mode: "rest",
      authClient: plainSignIn(createAuthClient({ apiFetch, store: sessionStore, scope: "cms" })),
      adoptSession: (session) => sessionStore.set(session),
      agency: createRestAgencyClient(apiFetch),
      async listWorkspaces(signal) {
        const summaries = await apiFetch<WorkspaceSummary[]>("/cms/workspaces", { signal });
        return summaries.map(toClientWorkspace);
      },
      openSite: (workspace, site, editorId) => {
        const siteFetch = createSiteApiFetch(workspace.key, site.slug, editorId);
        return {
          apiFetch: siteFetch,
          backend: createRestCmsBackend({ apiFetch: siteFetch }),
          loadFeatures: (signal) => loadSiteFeatures(siteFetch, signal)
        };
      }
    };
  }

  if (value && value !== "mock") {
    console.warn(`Unknown VITE_CMS_BACKEND "${value}" — falling back to the mock backend.`);
  }

  const agency = createMockAgencyClient(() => mockAuthClient.getUser()?.id ?? null);
  return {
    mode: "mock",
    authClient: mockAuthClient,
    adoptSession: (session) => mockAuthClient.adopt(session),
    agency,
    listWorkspaces: async () => (await agency.workspaces()).map(toClientWorkspace),
    openSite: (workspace, site) => ({
      apiFetch,
      backend: lazyMockCmsBackend,
      async loadFeatures(signal) {
        const { features, override } = await agency.siteFeatures(workspace.key, site.slug, signal);
        return { features, managesAnalytics: override === null || features.includes("analytics") };
      }
    })
  };
}
