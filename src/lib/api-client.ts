import { clearRejectedSession, type ApiFetch } from "@three-acts/sdk/auth";
import { isEditorLocked } from "../auth/editor-lock";
import { ApiRequestError, createApiClient } from "@three-acts/sdk";
import { sessionStore } from "../auth/session-store";

const baseUrl = import.meta.env?.VITE_API_URL;

const onUnauthorized = (token: string) => clearRejectedSession(sessionStore, token);
const client = createApiClient({ baseUrl, getAuthToken: sessionStore.getToken, onUnauthorized });

const setup = createApiClient({ baseUrl, getAuthToken: sessionStore.getToken, onUnauthorized, timeoutMs: 90_000 });

export const apiFetch: ApiFetch = (path, init) => {
  if (isEditorLocked() && !path.startsWith("/auth/") && path !== "/cms/workspaces") {
    return Promise.reject(new ApiRequestError("api", "unauthorized", "Sign in to continue editing.", 401));
  }
  const provisioning = init?.method === "POST" && /^\/cms\/agency\/workspaces\/[^/]+\/sites(\/availability|\/[^/]+\/(provision|duplicate))?$/.test(path);
  return (provisioning ? setup : client).apiFetch(path, init);
};

export function createSiteApiFetch(workspace: string, site: string, editorId: string): ApiFetch {
  const options = {
    baseUrl,
    workspace,
    site,
    onUnauthorized,
    getAuthToken: () => {
      const session = sessionStore.getState();
      if (isEditorLocked() || session?.user.id !== editorId || session.user.scope !== "cms") {
        throw new ApiRequestError("api", "unauthorized", "Sign in to open this workspace.", 401);
      }
      return session.token;
    }
  };
  const standard = createApiClient(options).apiFetch;
  // The API has a 30s budget for collecting the snapshot and building the page.
  const preview = createApiClient({ ...options, timeoutMs: 40_000 }).apiFetch;
  return async <T>(path: `/${string}`, init?: RequestInit) => {
    try {
      return await (path === "/cms/preview" ? preview : standard)<T>(path, init);
    } catch (error) {
      // Don't let a failed access check start another copy of itself.
      if (error instanceof ApiRequestError && error.status === 403 && path !== "/site/features" && path !== "/cms/collections" &&
        typeof window !== "undefined" && !isEditorLocked() && sessionStore.getState()?.user.id === editorId) {
        window.dispatchEvent(new Event("site-access-refused"));
      }
      throw error;
    }
  };
}
