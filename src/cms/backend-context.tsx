/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import type { ApiFetch } from "@three-acts/sdk/auth";
import { apiFetch as defaultApiFetch } from "../lib/api-client";
import type { MembersView, WorkspaceCapabilities } from "@three-acts/authoring/agency";
import type { AgencyClient } from "./agency-client";
import type { SiteContentClient } from "./site-content-client";
import type { ClientSite, ClientWorkspace } from "./resolve-backend";
import type { CmsBackend } from "./types";

/** The pinned package predates `manageCollections`, which agency owners and admins have. */
export type SiteCapabilities = Pick<WorkspaceCapabilities, "manageSites" | "delete"> & { manageCollections?: boolean };

type CmsBackendConnection = {
  backend: CmsBackend;
  apiFetch: ApiFetch;
  site?: ClientSite;
  workspace?: ClientWorkspace;
  onSiteAddress?: (origin: string | null) => void;
  agency?: AgencyClient;
  capabilities?: SiteCapabilities;
};

const CmsBackendContext = createContext<CmsBackendConnection | null>(null);

export function CmsBackendProvider({
  agency,
  apiFetch = defaultApiFetch,
  backend,
  capabilities,
  children,
  onSiteAddress,
  site,
  workspace
}: Omit<CmsBackendConnection, "apiFetch"> & { apiFetch?: ApiFetch; children: ReactNode }) {
  return <CmsBackendContext.Provider value={{ backend, apiFetch, site, workspace, onSiteAddress, agency, capabilities }}>{children}</CmsBackendContext.Provider>;
}

export function useCmsConnection(): CmsBackendConnection {
  const connection = useContext(CmsBackendContext);
  if (!connection) throw new Error("CMS connection requires CmsBackendProvider.");
  return connection;
}

type OpenSite = {
  [Method in keyof SiteContentClient]: SiteContentClient[Method] extends (key: string, siteSlug: string, ...rest: infer Rest) => infer Result
    ? (...rest: Rest) => Result : never;
};
export type SiteAdministration = {
  /** Agency owners and admins define collections. Clients never see how they're built. */
  manageCollections: boolean;
  /** Site administrators manage forms and see usage. */
  manageSite: boolean;
  content: OpenSite;
  slug: string;
  /** Who can open the workspace, to tell which form recipients may read answers. */
  members: () => Promise<MembersView>;
};

/** What this person may set up for the open site, or null without the agency store. The API checks again. */
export function useSiteAdministration(): SiteAdministration | null {
  const connection = useContext(CmsBackendContext);
  const agency = connection?.agency;
  const key = connection?.workspace?.key;
  const slug = connection?.site?.slug;
  const manageSite = connection?.capabilities?.manageSites ?? false;
  const manageCollections = connection?.capabilities?.manageCollections ?? connection?.capabilities?.delete ?? false;
  return useMemo(() => {
    if (!agency || !key || !slug) return null;
    const client = agency.siteContent;
    return {
      manageCollections,
      manageSite,
      slug,
      members: () => agency.members(key),
      content: {
        schema: () => client.schema(key, slug),
        updateSchema: (version, collections) => client.updateSchema(key, slug, version, collections),
        removeFromSchema: (removal) => client.removeFromSchema(key, slug, removal),
        forms: () => client.forms(key, slug),
        updateForms: (patch) => client.updateForms(key, slug, patch),
        usage: () => client.usage(key, slug)
      }
    };
  }, [agency, key, manageCollections, manageSite, slug]);
}

/** Standalone controls can still upload when no site library is mounted. */
export function useOptionalCmsBackend(): CmsBackend | undefined {
  return useContext(CmsBackendContext)?.backend;
}

export function useCmsBackend(): CmsBackend {
  return useCmsConnection().backend;
}

/** undefined keeps the legacy preview host, and an empty string renders a relative preview. */
export function useClientSiteOrigin(): string | undefined {
  const connection = useContext(CmsBackendContext);
  const usesLegacyPreview = connection?.workspace?.key === "default" && connection.site?.slug === "main";
  return connection?.site?.siteUrl ?? (connection?.site && !usesLegacyPreview ? "" : undefined);
}
