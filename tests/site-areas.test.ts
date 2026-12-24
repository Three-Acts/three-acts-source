import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { collectionRegistry } from "@three-acts/authoring/cms";
import type { CmsCollectionSummary, CmsDataAdapter, CmsStorageAdapter } from "../src/cms/types.ts";
import { SETTINGS_SECTIONS, SITE_AREAS, areaFromHash, areaGroups, collectionArea, isAreaEmpty, landingCollection, recordDestination, settingsSectionFromHash } from "../src/components/site/site-areas.ts";
import type { CollectionGroup } from "../src/components/workspace/collection-sidebar.tsx";
import { createWorkspaceController } from "../src/workspace/controller.ts";

// The registry's record collections, grouped as the workspace store groups them.
const groups: CollectionGroup[] = [];
for (const collection of collectionRegistry.filter((entry) => !entry.settingsView)) {
  const summary = { id: collection.id, label: collection.label, count: 1 } as CmsCollectionSummary;
  const group = groups.find((entry) => entry.group === collection.group);
  if (group) group.collections.push(summary);
  else groups.push({ group: collection.group, collections: [summary] });
}

describe("site areas", () => {
  it("calls the CMS empty when a site has only a shop or forms", () => {
    const only = (...ids: string[]) => groups.map(({ group, collections }) => ({ group, collections: collections.filter(({ id }) => ids.includes(id)) })).filter(({ collections }) => collections.length);
    const shop = only("orders", "products", "customers", "form-submissions");
    assert.equal(isAreaEmpty("cms", "orders", shop), true, "an open order belongs to Ecommerce");
    assert.equal(isAreaEmpty("cms", "form-submissions", only("form-submissions")), true);
    assert.equal(isAreaEmpty("cms", "", []), true);
    assert.equal(isAreaEmpty("ecommerce", "orders", shop), false);
    assert.equal(isAreaEmpty("cms", "customers", shop), false, "a customer opens wherever you are");
    assert.equal(isAreaEmpty("cms", "orders", only("orders", "articles")), false, "it's about to open the site's own collection");
  });

  it("keeps the CMS empty until a site collection is registered, even when settings are available", async () => {
    const items = collectionRegistry.filter(item => item.settingsView)
      .map(item => ({ ...item, count: 0, queuedCount: 0 }));
    const data = { async listCollections() { return [...items]; } } as CmsDataAdapter;
    const { actions, store, views } = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
    actions.collections.load();
    await new Promise<void>(resolve => setImmediate(resolve));
    const empty = views.collections(store.get());
    assert.equal(empty.active, undefined);
    assert.equal(empty.activeId, "");
    assert.equal(empty.isLoading, false);
    assert.equal(store.get().list.isLoading, false);
    assert.deepEqual(empty.groups, []);
    assert.deepEqual(empty.settingsCollections.map(item => item.settingsView).sort(), ["media", "pages", "redirects", "site"]);
    items.push({ ...collectionRegistry.find(item => item.id === "authors")!, id: "custom-speakers", label: "Speakers", count: 0, queuedCount: 0 });
    await actions.collections.refresh();
    const refreshed = views.collections(store.get());
    assert.equal(refreshed.active?.id, "custom-speakers");
    assert.deepEqual(refreshed.groups.flatMap(group => group.collections.map(item => item.id)), ["custom-speakers"]);
  });

  it("keeps initial registry failures available for retry and leaves confirmed collections in place on later errors", async () => {
    let offline = true;
    const items = collectionRegistry.filter(({ id }) => id === "media-library" || id === "articles")
      .map(collection => ({ ...collection, count: 0, queuedCount: 0 }));
    const data = {
      async listCollections() {
        if (offline) throw new Error("Offline");
        return items;
      }
    } as CmsDataAdapter;
    const { actions, store, views } = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
    actions.collections.load();
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(store.get().collections.isLoading, false);
    assert.equal(store.get().collections.loadError, "Offline");
    assert.equal(store.get().error, null);
    await actions.collections.refresh();
    assert.equal(store.get().collections.loadError, "Offline");
    offline = false;
    await actions.collections.refresh();
    assert.equal(store.get().collections.loadError, undefined);
    assert.equal(store.get().collections.activeId, "articles");
    assert.equal(views.collections(store.get()).settingsCollections[0]?.id, "media-library");
    offline = true;
    await actions.collections.refresh();
    assert.equal(store.get().collections.loadError, undefined);
    assert.equal(store.get().collections.activeId, "articles");
    assert.equal(store.get().error, "Offline");
  });

  it("opens a redirect separately from the site singleton and skips non-editable references", () => {
    const target = (id: string) => recordDestination(collectionRegistry.find(collection => collection.id === id)!, "chosen");
    assert.deepEqual(target("redirect-rules"), { area: "settings", entry: { redirectId: "chosen" } });
    assert.deepEqual(target("site-settings"), { area: "settings", entry: { recordId: "chosen" } });
    assert.deepEqual(target("page-settings"), { area: "pages", entry: { recordId: "chosen" } });
    assert.deepEqual(target("articles"), { area: "cms" });
    assert.deepEqual(target("products"), { area: "ecommerce" });
    assert.equal(target("form-submissions"), null);
    assert.deepEqual(target("media-library"), { area: "assets", entry: { recordId: "chosen" } });
  });

  it("lists each record collection in at most one panel", () => {
    const ids = (area: "cms" | "ecommerce" | "forms") => areaGroups(area, groups).flatMap(({ collections }) => collections.map(({ id }) => id));
    const [cms, ecommerce, forms] = [ids("cms"), ids("ecommerce"), ids("forms")];
    const all = [...cms, ...ecommerce, ...forms];
    assert.equal(new Set(all).size, all.length);
    for (const id of all) assert.notEqual(collectionArea(id), null, id);
    assert.ok(cms.includes("articles"));
  });

  it("moves form submissions out of the CMS panel into Forms", () => {
    assert.equal(collectionArea("form-submissions"), "forms");
    assert.deepEqual(areaGroups("forms", groups).flatMap(({ collections }) => collections.map(({ id }) => id)), ["form-submissions"]);
    assert.equal(landingCollection("forms", groups), "form-submissions");
  });

  it("orders the rail as the design does", () => {
    assert.deepEqual(SITE_AREAS.map(({ id }) => id), ["cms", "pages", "assets", "forms", "ecommerce", "people", "settings"]);
    assert.equal(areaFromHash("#forms"), "forms");
    assert.equal(areaFromHash("#people"), "people");
  });

  it("shows the shop as Sales and Catalogue with short names, without customers or reviews", () => {
    const ecommerce = areaGroups("ecommerce", groups);
    assert.deepEqual(ecommerce.map(({ group }) => group), ["Sales", "Catalogue"]);
    assert.deepEqual(ecommerce.flatMap(({ collections }) => collections.map(({ label }) => label)), ["Orders", "Discounts", "Products", "Categories"]);
    assert.equal(collectionArea("customers"), null);
    assert.equal(collectionArea("product-reviews"), null);
  });

  it("reads the area from the address, including the dashboard's older links", () => {
    assert.equal(areaFromHash("#pages"), "pages");
    assert.equal(areaFromHash("#settings"), "settings");
    assert.equal(areaFromHash("#site-settings"), "settings");
    assert.equal(areaFromHash("#page-settings"), "pages");
    assert.equal(areaFromHash(""), null);
    assert.equal(areaFromHash("#nope"), null);
  });

  it("reopens an area on the collection last open there, else its first", () => {
    assert.equal(landingCollection("ecommerce", groups), "orders");
    assert.equal(landingCollection("ecommerce", groups, "products"), "products");
    assert.equal(landingCollection("cms", groups, "products"), "articles");
    assert.equal(landingCollection("ecommerce", groups, "customers"), "orders");
  });

  it("gives every settings page its own address, and General to anything else", () => {
    assert.deepEqual(SETTINGS_SECTIONS.map(({ label }) => label), ["General", "Publishing", "Analytics & SEO", "Redirects", "Shop", "Emails", "Website members", "Live values", "Website activity", "Published versions"]);
    for (const { id } of SETTINGS_SECTIONS) assert.equal(settingsSectionFromHash(`#settings/${id}`), id);
    for (const hash of ["#settings", "#settings/usage", "#pages/shop", ""]) assert.equal(settingsSectionFromHash(hash), "general");
  });
});
