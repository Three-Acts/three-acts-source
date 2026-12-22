import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import type { ApiFetch } from "@three-acts/sdk/auth";
import { describeCmsError } from "../src/cms/errors.ts";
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
