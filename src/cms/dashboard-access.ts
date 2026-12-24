import { ApiRequestError } from "@three-acts/sdk";
import { useMemo } from "react";
import { isEditorLocked } from "../auth/editor-lock";
import type { AgencyClient } from "./agency-client";
import type { WorkspaceDirectory } from "../screens/workspaces-dashboard";

/** Visibility and focus usually arrive together. During a lock, wait for the
 * same editor to prove their scope again before starting any protected read. */
export function listenForAccessChecks(check: () => void, refused = check) {
  let frame = 0;
  const onReturn = () => {
    cancelAnimationFrame(frame);
    if (!document.hidden && !isEditorLocked()) frame = requestAnimationFrame(check);
  };
  window.addEventListener("editor-session-restored", check);
  window.addEventListener("site-access-refused", refused);
  window.addEventListener("focus", onReturn);
  document.addEventListener("visibilitychange", onReturn);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("editor-session-restored", check);
    window.removeEventListener("site-access-refused", refused);
    window.removeEventListener("focus", onReturn);
    document.removeEventListener("visibilitychange", onReturn);
  };
}

export function useDashboardAgency(agency: AgencyClient, refresh: () => void) {
  return useMemo(() => observeDashboardRefusals(agency, refresh), [agency, refresh]);
}

/** Agency reads and writes both conceal lost access behind 404. This observer
 * belongs to the dashboard only. Directory refreshes use the original client. */
export function observeDashboardRefusals(agency: AgencyClient, refresh: () => void): AgencyClient {
  return { ...watchRefusals(agency, refresh), siteContent: watchRefusals(agency.siteContent, refresh) };
}

function watchRefusals<Client extends object>(client: Client, refresh: () => void): Client {
  const watched = { ...client };
  for (const name of Object.keys(client) as (keyof Client)[]) {
    const method = client[name];
    if (typeof method !== "function") continue;
    (watched as Record<PropertyKey, unknown>)[name] = async (...args: unknown[]) => {
      try {
        return await (method as unknown as (...args: unknown[]) => Promise<unknown>).apply(client, args);
      } catch (error) {
        // A feature this site doesn't have isn't lost access.
        if (error instanceof ApiRequestError && error.code !== "feature_disabled" && (error.status === 403 || error.status === 404 || error.status === 410)) refresh();
        throw error;
      }
    };
  }
  return watched;
}

/** A refusal followed by a failed refresh isn't a verified role. Keep the
 * mounted read-only page and its draft until a fresh directory is available. */
export function suspendManagement(directory: WorkspaceDirectory): WorkspaceDirectory {
  if (directory.status !== "ready") return directory;
  const me = directory.me;
  return {
    ...directory,
    me: me && {
      ...me,
      capabilities: { ...me.capabilities, manageTeam: false, manageWorkspaces: false, editSettings: false, transferOwnership: false }
    },
    workspaces: directory.workspaces.map((workspace) => ({
      ...workspace,
      capabilities: { open: workspace.capabilities.open, manageCollections: false, manageSites: false, manageMembers: false, invite: false, editSettings: false, delete: false }
    }))
  };
}
