import assert from "node:assert/strict";
import { test } from "node:test";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { collectionRegistry } from "@three-acts/authoring/cms";
import type { CmsCollection, CmsRecordValue } from "../src/cms/types";
import { createStore } from "../src/workspace/store";

(globalThis as { React?: typeof React }).React = React;
const RecordEditor = await import("../src/components/editor/record-editor");
const { ToastProvider } = await import("../src/components/atoms");
const { CmsBackendProvider } = await import("../src/cms/backend-context");
const { mockCmsBackend } = await import("../src/cms/mock-adapter");

/** The editor's fields for an item whose every value differs from its live copy. The rich text control loads on its own, so it is left out. */
function renderFields({ fields, ...rest }: CmsCollection, locked = false) {
  const collection = { ...rest, fields: fields.filter((field) => !("format" in field && field.format === "rich-text")) };
  const values = Object.fromEntries(collection.fields.map((field): [string, CmsRecordValue] => [field.key,
    field.type === "boolean" ? true : field.type === "number" ? 7 : field.type === "datetime" ? "2026-11-06T10:00:00.000Z" : field.type === "text" || field.type === "slug" ? "draft" : ""]));
  const record = { id: "r1", publishStatus: "draft", createdAt: "c", modifiedAt: "m", values, liveValues: {} };
  const view = () => ({
    collection: { ...collection, count: 1, queuedCount: 0 }, record, lastSaved: record, selectedId: "r1", isDirty: false, isSaving: false, hasConflict: false,
    saveIssue: null, saveIssueKind: null, fieldErrors: [], statusIssue: null, loadError: null, autosaves: true, uploadingField: null, autosave: { phase: "idle" },
    differsFromLive: true, referenceUses: locked ? [{ collectionId: "articles", collectionLabel: "Articles", id: "a1", title: "An article" }] : []
  });
  const source = { store: createStore({}), view, actions: { resetField: () => null } } as never;
  const editor = createElement(RecordEditor.Provider, { source, children: createElement(RecordEditor.Scope, null, createElement(RecordEditor.Fields)) });
  return renderToStaticMarkup(createElement(ToastProvider, null, createElement(CmsBackendProvider, { backend: mockCmsBackend, children: editor })));
}
const collection = (id: string) => collectionRegistry.find((candidate) => candidate.id === id)!;
const changedLabels = (html: string) => [...html.matchAll(/data-field-reset=""[^>]*><svg.*?<\/svg>([^<]+)</g)].map(([, label]) => label);
const labelIcons = (html: string) => html.match(/<(label|legend)[^>]*>(<button[^>]*data-field-reset[^>]*>)?<svg/g)?.length ?? 0;

const plain = ["orders", "customers", "discount-codes", "product-reviews", "form-submissions", "media-library", "redirect-rules", "site-settings", "page-settings"];

test("only the items a site publishes get type icons and blue labels", () => {
  for (const candidate of collectionRegistry) {
    const html = renderFields(candidate);
    const expected = !plain.includes(candidate.id);
    assert.equal(labelIcons(html) > 0, expected, `${candidate.id}: icons`);
    assert.equal(changedLabels(html).length > 0, expected, `${candidate.id}: blue labels`);
  }
});

test("a field nobody can edit never offers a reset", () => {
  const articles = collection("articles");
  const synced = { ...articles, fields: [...articles.fields, { key: "syncedAt", label: "Synced at", type: "datetime" as const, readOnly: true }] };
  const labels = changedLabels(renderFields(synced));
  for (const label of ["Synced at", articles.fields.find(({ key }) => key === "readingTime")!.label]) assert.ok(!labels.includes(label), label);
  // Other items point at a category by its slug, so it is locked while they do.
  assert.ok(changedLabels(renderFields(collection("article-categories"))).includes("Slug"));
  assert.ok(!changedLabels(renderFields(collection("article-categories"), true)).includes("Slug"));
});
