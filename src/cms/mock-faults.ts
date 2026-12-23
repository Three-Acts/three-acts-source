import { ApiRequestError } from "@three-acts/sdk";

/**
 * Mock-only switches (sessionStorage), so failure states can be tried in the
 * browser: `three-acts:mock-fail` lists client methods that fail like a
 * dropped connection, e.g. "listRecords, publishing.get".
 */
export const MOCK_FAIL_KEY = "three-acts:mock-fail";

/** Client methods, listed the same way, that wait until they're taken off the list: a save caught on its way. */
export const MOCK_HOLD_KEY = "three-acts:mock-hold";

/** How the mock's next site rebuild ends: `error`, `unconfigured` (no deploy hook) or `stalled` (stops reporting). Anything else succeeds. */
export const MOCK_DEPLOY_KEY = "three-acts:mock-deploy";

/** `1` starts the mock site with form emails its developer set up outside Source. */
export const MOCK_FORM_INBOX_KEY = "three-acts:mock-form-inbox";

export function mockSetting(key: string): string {
  try {
    return typeof window === "undefined" ? "" : (window.sessionStorage.getItem(key) ?? "");
  } catch {
    return "";
  }
}

const listed = (key: string) => new Set(mockSetting(key).split(",").map((name) => name.trim()).filter(Boolean));

export function failingMethods(): Set<string> {
  return listed(MOCK_FAIL_KEY);
}

/** Wraps each method so it fails when listed under `prefix + name` (e.g. "publishing.get"). */
export function withMockFailures<TAdapter extends object>(adapter: TAdapter, prefix = "", latencyMs = 250): TAdapter {
  const wrapped = { ...adapter };
  for (const name of Object.keys(adapter) as (keyof TAdapter)[]) {
    const method = adapter[name];
    if (typeof method !== "function") continue;
    (wrapped as Record<string, unknown>)[name as string] = async (...args: unknown[]) => {
      while (listed(MOCK_HOLD_KEY).has(`${prefix}${String(name)}`)) await new Promise((resolve) => setTimeout(resolve, 50));
      if (failingMethods().has(`${prefix}${String(name)}`)) {
        await new Promise((resolve) => setTimeout(resolve, latencyMs));
        throw new ApiRequestError("network", "network_error", "The CMS couldn't be reached.");
      }
      return (method as (...methodArgs: unknown[]) => unknown).apply(adapter, args);
    };
  }
  return wrapped;
}
