import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError, createApiClient } from "@three-acts/sdk";
import { createRestAgencyClient } from "../src/cms/agency-client.ts";

test("reads and replaces website overrides through the authenticated agency route", async () => {
  const requests: Array<{ url: string; method?: string; authorization: string | null; body: unknown }> = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    requests.push({
      url: String(input),
      method: init?.method,
      authorization: new Headers(init?.headers).get("authorization"),
      body
    });
    const override = body?.features ?? null;
    return Response.json({ ok: true, data: { features: override ?? ["forms"], override } });
  };
  const { apiFetch } = createApiClient({ fetch, getAuthToken: () => "sample-editor" });
  const agency = createRestAgencyClient(apiFetch);
  const scope = ["client / west", "outlet?extra=1"] as const;

  assert.deepEqual(await agency.siteFeatures(...scope), { features: ["forms"], override: null });
  assert.deepEqual(await agency.updateSiteFeatures(...scope, []), { features: [], override: [] });
  assert.deepEqual(await agency.updateSiteFeatures(...scope, ["auth"]), { features: ["auth"], override: ["auth"] });
  assert.deepEqual(await agency.updateSiteFeatures(...scope, null), { features: ["forms"], override: null });

  const url = "/api/cms/agency/workspaces/client%20%2F%20west/sites/outlet%3Fextra%3D1/features";
  assert.deepEqual(requests, [
    { url, method: "GET", authorization: "Bearer sample-editor", body: undefined },
    { url, method: "PATCH", authorization: "Bearer sample-editor", body: { features: [] } },
    { url, method: "PATCH", authorization: "Bearer sample-editor", body: { features: ["auth"] } },
    { url, method: "PATCH", authorization: "Bearer sample-editor", body: { features: null } }
  ]);
});

test("reads what capabilities hold and the platform defaults, and skips capabilities it doesn’t know", async () => {
  const saved = { features: ["forms"], override: ["forms"] };
  const read = (extra: object) => createRestAgencyClient(createApiClient({
    fetch: async () => Response.json({ ok: true, data: { ...saved, ...extra } })
  }).apiFetch).siteFeatures("client", "shop");
  assert.deepEqual(await read({ available: ["forms", "bookings"], defaults: ["forms", "auth", "bookings"], inUse: { forms: 4 } }),
    { ...saved, available: ["forms"], defaults: ["auth", "forms"], inUse: { forms: 4 } });
  assert.deepEqual(await read({}), saved, "older APIs leave them out");
});

test("preserves denied updates and cancels a capability read", async () => {
  const fetch: typeof globalThis.fetch = async (_input, init) => {
    init?.signal?.throwIfAborted();
    return Response.json({
      ok: false, error: { code: "forbidden", message: "You cannot manage websites." }
    }, { status: 403 });
  };
  const agency = createRestAgencyClient(createApiClient({ fetch }).apiFetch);
  await assert.rejects(agency.updateSiteFeatures("client", "shop", ["forms"]),
    (error) => error instanceof ApiRequestError && error.status === 403 && error.code === "forbidden");

  const controller = new AbortController();
  controller.abort();
  await assert.rejects(agency.siteFeatures("client", "shop", controller.signal),
    (error) => error instanceof ApiRequestError && error.kind === "aborted");
});

test("fails closed for malformed website capability settings and propagates a missing management route", async () => {
  let response = Response.json({ ok: true, data: { features: ["forms"] } });
  const fetch: typeof globalThis.fetch = async () => response;
  const agency = createRestAgencyClient(createApiClient({ fetch }).apiFetch);
  const unreadable = (error: unknown) => error instanceof ApiRequestError && error.kind === "unreadable";

  await assert.rejects(agency.siteFeatures("client", "shop"), unreadable);
  response = Response.json({ ok: true, data: { features: ["forms"], override: ["unknown"] } });
  await assert.rejects(agency.updateSiteFeatures("client", "shop", ["forms"]), unreadable);
  response = Response.json({ ok: false, error: { code: "not_found", message: "Route not found." } }, { status: 404 });
  await assert.rejects(agency.siteFeatures("client", "shop"),
    (error) => error instanceof ApiRequestError && error.status === 404 && error.code === "not_found");
});
