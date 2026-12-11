import type { ApiFetch } from "@three-acts/sdk/auth";
import { ApiRequestError, createApiClient } from "@three-acts/sdk";
import { sessionStore } from "../auth/session-store";

const baseUrl = import.meta.env?.VITE_API_URL;

export const apiFetch = createApiClient({ baseUrl, getAuthToken: () => sessionStore.getToken() }).apiFetch;

export function createSiteApiFetch(workspace: string, site: string, editorId: string): ApiFetch {
  return createApiClient({
    baseUrl,
    workspace,
    site,
    getAuthToken: () => {
      const session = sessionStore.getState();
      if (session?.user.id !== editorId) {
        throw new ApiRequestError("api", "unauthorized", "Sign in to open this workspace.", 401);
      }
      return session.token;
    }
  }).apiFetch;
}
