import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import type { ApiFetch } from "@three-acts/sdk/auth";
import { canRetry, describeAccountError, describeCmsError, describeServiceError, describeUploadError } from "../src/cms/errors.ts";
import { createRestCmsBackend } from "../src/cms/rest-backend.ts";
import { CmsError } from "../src/cms/types.ts";

const recordChanged = "This record was changed elsewhere. Reload it to see the latest version before saving again.";

test("a record someone else saved asks for a reload", () => {
  for (const message of [
    "This record was changed elsewhere. Reload and try again.",
    "The record changed while saving. Review your changes and try again.",
    "This record changed while it was being checked. Reload and try again.",
    "Reload the current item before restoring.",
    "Reload the item before deleting it.",
    "Published content changed",
    ""
  ]) assert.equal(describeCmsError(new CmsError("conflict", message)), recordChanged, message);
});

test("conflicts about domains, hosting, forms and settings keep the API’s explanation", () => {
  for (const message of [
    "shop.example is already used by another Vercel project. Remove it there first.",
    "The website address changed. Check the primary domain again.",
    "Vercel hasn’t confirmed this branch. Refresh to check again.",
    "This submission was already received.",
    "Someone else changed this at the same time. Try again.",
    "This path already has a rule. Review it in Settings → Redirects.",
    "Another record now uses this item. Refresh and review its references before deleting."
  ]) assert.equal(describeCmsError(new CmsError("conflict", message)), message);
});

test("the domain conflict survives the REST client", async () => {
  const message = "shop.example is already one of this site’s domains.";
  const apiFetch: ApiFetch = () => Promise.reject(new ApiRequestError("api", "conflict", message, 409));
  const backend = createRestCmsBackend({ apiFetch });
  await assert.rejects(backend.publishing!.addDomain("shop.example"), (error) => describeCmsError(error) === message);
});

test("a setting a site's database can't hold yet is explained in the API's words", async () => {
  const message = "This website’s database needs an update before this can be turned on. Ask your developer to apply the page noindex migration.";
  const { data } = createRestCmsBackend({ apiFetch: () => Promise.reject(new ApiRequestError("api", "validation", message, 400)) });
  const record = { id: "a", values: {}, liveValues: null, publishStatus: "draft" as const, createdAt: "", modifiedAt: "", publishedAt: null };
  for (const collection of ["page-settings", "site-settings"]) {
    await assert.rejects(data.saveRecord(collection, record), (error) => describeCmsError(error) === message, collection);
    await assert.rejects(data.createRecord(collection, {}), (error) => describeCmsError(error) === message, `the first ${collection}`);
  }
});

/** What the person is told when a REST call fails this way. */
async function failure(error: ApiRequestError) {
  const { data } = createRestCmsBackend({ apiFetch: () => Promise.reject(error) });
  return data.listCollections().then(() => assert.fail("expected a failure"), (thrown: unknown) => thrown);
}
const api = (code: string, message: string, status: number) => new ApiRequestError("api", code, message, status);
const offline = () => new ApiRequestError("network", "network_error", "Failed to fetch");
const crashed = () => new ApiRequestError("unreadable", "unreadable_response", "The API returned an unreadable response (500).", 500);
const notConfigured = () => api("unavailable", "Cloudflare R2 is not configured. Set the account ID, bucket, and R2 credentials.", 503);

test("a dropped connection is only claimed when the server never answered", async () => {
  assert.equal(describeUploadError(await failure(offline())), "The connection dropped before it finished.");
  for (const answered of [notConfigured(), crashed()]) {
    const told = describeUploadError(await failure(answered));
    assert.equal(told, "Uploads aren’t available right now. Try again later, or ask your developer to check file storage.");
  }
});

test("technical text never reaches the person", async () => {
  assert.equal(describeCmsError(await failure(offline())), "Couldn’t reach the server. Check your connection and try again.");
  assert.equal(describeCmsError(await failure(crashed())), "Something went wrong on the server. Try again shortly.");
  assert.equal(describeCmsError(await failure(notConfigured())), "This isn’t available right now. Try again shortly.");
  assert.equal(describeCmsError(await failure(api("internal_server_error", "Unexpected API error.", 500))), "Something went wrong on the server. Try again shortly.");
  assert.equal(describeCmsError(offline()), "Couldn’t reach the server. Check your connection and try again.");
});

test("an ended session asks to sign in again, and a refusal keeps the permission wording", async () => {
  assert.equal(describeCmsError(await failure(api("unauthorized", "Sign in to continue.", 401))), "Your session ended. Sign in again, then try once more.");
  assert.equal(describeCmsError(await failure(api("forbidden", "Editors cannot publish.", 403))), "You don't have permission to do that.");
});

test("Try again is offered only when the same request could succeed", async () => {
  for (const refused of [api("validation", "File exceeds the 4 MiB upload limit.", 400), api("forbidden", "No.", 403)]) {
    assert.equal(canRetry(await failure(refused)), false, refused.message);
  }
  assert.equal(canRetry(new CmsError("validation", "“a.png” is empty.")), false);
  for (const passing of [offline(), crashed(), notConfigured(), api("unauthorized", "Sign in.", 401), api("rate_limited", "Slow down.", 429)]) {
    assert.equal(canRetry(await failure(passing)), true, passing.message);
  }
});

test("sign-in keeps the reason for a wrong password and hides transport text", () => {
  assert.equal(describeAccountError(api("unauthorized", "Incorrect email or password.", 401)), "Incorrect email or password.");
  assert.equal(describeAccountError(offline()), "Couldn’t reach the server. Check your connection and try again.");
  assert.equal(describeAccountError(crashed()), "Sign-in isn’t working right now. Try again shortly.");
});

test("hosting and private file refusals keep the API’s words, and crashes don’t reach the screen", () => {
  for (const [code, message, status] of [
    ["forbidden", "Vercel refused the request. Ask your agency to check the site’s Vercel token.", 403],
    ["not_found", "shop.example isn’t on this site’s Vercel project.", 404],
    ["unavailable", "Check this project’s GitHub connection in Vercel.", 503]
  ] as const) assert.equal(describeServiceError(api(code, message, status)), message);
  assert.equal(describeServiceError(api("internal_server_error", "Boom at line 3", 500)), "Something went wrong on the server. Try again shortly.");
  assert.equal(describeServiceError(api("unauthorized", "Sign in to continue.", 401)), describeCmsError(api("unauthorized", "x", 401)));
  const administrator = "Contact your workspace administrator to reset your editor password.";
  assert.equal(describeAccountError(api("recovery_unavailable", administrator, 503), "Password reset"), administrator);
  const setup = "Add the owner's email and password to CMS_EDITORS before the first sign-in.";
  assert.equal(describeAccountError(api("agency_unconfigured", setup, 503)), setup);
  // Other setup text is for whoever runs the server, not for anyone at the sign-in screen.
  for (const [code, message] of [
    ["auth_unconfigured", "Set AUTH_SECRET to a random secret of at least 32 characters."],
    ["agency_unconfigured", "Set both AGENCY_SUPABASE_URL and AGENCY_SUPABASE_SERVICE_ROLE_KEY."],
    ["collections_unconfigured", "Check the website's editorial collection configuration."]
  ]) assert.equal(describeAccountError(api(code, message, 503)), "Sign-in isn’t working right now. Try again shortly.");
});
