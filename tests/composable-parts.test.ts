import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";
import * as React from "react";
import { createElement, createRef, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The root test run has no tsconfig, so TSX compiles to classic `React.createElement` calls.
(globalThis as { React?: typeof React }).React = React;
// Vite turns SVG imports into URLs; here each is an empty one.
register(`data:text/javascript,${encodeURIComponent(`export async function load(url, context, next) { return url.endsWith(".svg") ? { format: "module", shortCircuit: true, source: "export default ''" } : next(url, context); }`)}`);
const Toolbar = await import("../src/components/workspace/toolbar");
const { Bar } = await import("../src/components/atoms/bar");
const { Button } = await import("../src/components/atoms/button");
const { Input } = await import("../src/components/atoms/input");
const { FormField } = await import("../src/components/atoms/form-field");
const { DetailList, DetailRow, Section } = await import("../src/components/atoms/section");
const { EditorSection } = await import("../src/components/editor/editor-section");
const { NavItem } = await import("../src/components/atoms/nav-item");
const { Tab } = await import("../src/components/atoms/tab");
const { MenuItem, MenuItems, MenuPopup, MenuSeparator } = await import("../src/components/atoms/menu");
const { PopoverHeader, PopoverPopup } = await import("../src/components/atoms/popover");
const { Menu } = await import("@base-ui/react/menu");
const { Popover } = await import("@base-ui/react/popover");
const { Tabs } = await import("@base-ui/react/tabs");
const { PageHeader, WorkspaceCounts } = await import("../src/components/dashboard/page-header");
const RecordEditor = await import("../src/components/editor/record-editor");
const { createStore } = await import("../src/workspace/store");

// F7 residue: custom parts take ordinary DOM props and compose them.

test("Toolbar.Root and Search pass DOM props through (F7)", () => {
  const html = renderToStaticMarkup(
    createElement(
      Toolbar.Root,
      { title: "Articles", className: "extra-root", "data-testid": "toolbar", id: "records-toolbar" } as never,
      createElement(Toolbar.Search, { value: "", onChange: () => {}, className: "extra-search", "data-testid": "search" } as never)
    )
  );
  assert.match(html, /<header[^>]*class="[^"]*extra-root/);
  assert.match(html, /<header[^>]*data-testid="toolbar"/);
  assert.match(html, /<header[^>]*id="records-toolbar"/);
  assert.match(html, /data-testid="search"/);
  assert.match(html, /class="[^"]*extra-search/);
});

test("Toolbar.Root of kind assets is a container for its compact labels", () => {
  const html = renderToStaticMarkup(createElement(Toolbar.Root, { kind: "assets", title: "Assets" } as never, createElement(Toolbar.Title)));
  assert.match(html, /<header[^>]*class="[^"]*@container\/toolbar/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(Toolbar.Root, { title: "Articles" } as never, null)), /@container/);
});

test("Bar lays out leading, start and end with its edge, and composes a tag", () => {
  const html = renderToStaticMarkup(
    createElement(Bar, {
      className: "border-cms-line-strong",
      edge: "top",
      end: createElement("button", null, "Save"),
      leading: createElement("span", null, "Logo"),
      render: createElement("footer"),
      start: createElement("h2", null, "Title"),
      "data-testid": "bar"
    } as never)
  );
  const root = html.match(/^<footer[^>]*class="([^"]*)"/)?.[1].split(" ") ?? [];
  assert.match(html, /^<footer[^>]*data-testid="bar"/);
  for (const name of ["flex", "h-bar", "items-center", "gap-2", "pr-3", "border-t", "pl-0"]) assert.ok(root.includes(name), `root has ${name}`);
  assert.ok(root.includes("border-cms-line-strong") && !root.includes("border-cms-line"), "a caller's border colour replaces the default");
  const slot = (content: string) => html.match(new RegExp(`<div class="([^"]*)">${content}`))?.[1].split(" ") ?? [];
  assert.ok(["flex-1", "min-w-0"].every((name) => slot("<h2>").includes(name)), "start fills and can shrink");
  assert.ok(["ml-auto", "shrink-0"].every((name) => slot("<button>").includes(name)), "end hugs the far edge");
  assert.ok(html.indexOf("Logo") < html.indexOf("Title") && html.indexOf("Title") < html.indexOf("Save"));

  const plain = renderToStaticMarkup(createElement(Bar, { start: "x" } as never)).match(/^<div[^>]*class="([^"]*)"/)?.[1].split(" ") ?? [];
  assert.ok(plain.includes("border-b") && plain.includes("pl-3"), "a bottom edge and 12px sides by default");
  assert.doesNotMatch(renderToStaticMarkup(createElement(Bar, { edge: "none", start: "x" } as never)), /border-/);
});

test("Button shows a Counter after its label, and none at zero", () => {
  const html = renderToStaticMarkup(createElement(Button, { count: 2 }, "Filter"));
  assert.match(html, /Filter<span aria-hidden="true" class="[^"]*rounded-full[^"]*bg-cms-accent[^"]*">2<\/span><\/button>$/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(Button, { count: 0 }, "Filter")), /bg-cms-accent/);
});

test("Tab: an underline link marks the current page; a pill follows its Base UI state", () => {
  const current = renderToStaticMarkup(createElement(Tab, { active: true, href: "/team" }, "Team"));
  assert.match(current, /^<a aria-current="page"[^>]*href="\/team"/);
  assert.match(current, /class="[^"]*border-cms-text/);
  const other = renderToStaticMarkup(createElement(Tab, { href: "/" }, "Dashboard"));
  assert.match(other, /class="[^"]*border-transparent/);
  assert.doesNotMatch(other, /aria-current/);
  const pills = renderToStaticMarkup(
    createElement(Tabs.Root, { defaultValue: "write" }, createElement(Tabs.List, null,
      createElement(Tab, { render: createElement(Tabs.Tab, { value: "write" }) as unknown as ReactElement<Record<string, unknown>>, variant: "pill" }, "Write"),
      createElement(Tab, { render: createElement(Tabs.Tab, { value: "preview" }) as unknown as ReactElement<Record<string, unknown>>, variant: "pill" }, "Preview")))
  );
  assert.match(pills, /<button[^>]*aria-selected="true"[^>]*class="[^"]*data-active:bg-cms-raised[^"]*"[^>]*>Write<\/button>/);
  assert.match(pills, /<button[^>]*aria-selected="false"[^>]*>Preview<\/button>/);
  assert.doesNotMatch(pills, /aria-current/);
});

test("NavItem marks the current row and shows an optional count", () => {
  const html = renderToStaticMarkup(createElement(NavItem, { active: true, children: "Articles", count: 40, onSelect: () => {} }));
  assert.match(html, /^<button aria-current="page"[^>]*type="button"><span class="truncate">Articles<\/span><span class="[^"]*tabular-nums/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(NavItem, { children: "Pages", onSelect: () => {} })), /tabular-nums|aria-current/);
});

test("PageHeader: a directory skeletons a workspace's name; a tab announces its status", () => {
  const loading = renderToStaticMarkup(createElement(PageHeader, { kind: "directory", loading: true, mark: {}, search: { label: "Find a site", placeholder: "Find a site", query: "", onQuery: () => {}, view: "grid", onView: () => {} } }));
  assert.doesNotMatch(loading, /<h1/);
  assert.match(loading, /<input[^>]*disabled=""/);
  assert.match(loading, /aria-label="Grid"[^>]*disabled=""/);
  assert.doesNotMatch(loading, /aria-live/);
  const workspace = renderToStaticMarkup(createElement(PageHeader, { description: createElement(WorkspaceCounts, { members: 1, sites: 2 }), kind: "directory", mark: { name: "Cedar House" }, title: "Cedar House" }));
  assert.match(workspace, /<h1[^>]*>Cedar House<\/h1><p[^>]*>.*2 sites.*1 member</);
  const tab = renderToStaticMarkup(createElement(PageHeader, { kind: "tab", status: "Unsaved changes", title: "Settings" }));
  assert.match(tab, /<p aria-live="polite"[^>]*>Unsaved changes<\/p>/);
});

const classesOf = (html: string, tag: string) => new Set(html.match(new RegExp(`<${tag}[^>]*class="([^"]*)"`))?.[1].split(" ") ?? []);
const hasAll = (classes: Set<string>, ...names: string[]) => names.every((name) => classes.has(name));

// Base UI links labels, help and errors to the control after mount, so these
// check the server markup: each field keeps its label, mark, control and text.
test("Input is the bare field; FormField owns its label, help and error", () => {
  const bare = renderToStaticMarkup(createElement(Input, { defaultValue: "Cedar House" }));
  assert.match(bare, /^<input /);
  assert.doesNotMatch(bare, /<label/);
  const field = renderToStaticMarkup(createElement(FormField, { children: createElement(Input, { required: true }), description: "Shown on the byline.", error: "Enter a name.", label: "Name", required: true }));
  assert.match(field, /<label[^>]*>Name<span aria-hidden="true"[^>]*>\*<\/span><\/label><p[^>]*>Shown on the byline\.<\/p><input[^>]*aria-invalid="true"[^>]*required=""/);
  assert.match(field, />Enter a name\.<\/div><\/div>$/);
});

test("Sign-in keeps its labelled, required email and password fields", async () => {
  const { LoginScreen } = await import("../src/screens/login-screen");
  const html = renderToStaticMarkup(createElement(LoginScreen, { isLoading: false, onSignIn: () => {} }));
  for (const [label, type, autoComplete] of [["Email", "email", "email"], ["Password", "password", "current-password"]]) {
    const field = html.match(new RegExp(`<label[^>]*>${label}<span aria-hidden="true"[^>]*>\\*</span></label>(<input[^>]*>)`))?.[1] ?? "";
    assert.ok(field, `${label} is labelled, marked required and followed by its input`);
    assert.match(field, new RegExp(`autoComplete="${autoComplete}"|autocomplete="${autoComplete}"`));
    assert.match(field, new RegExp(`type="${type}"`));
    assert.match(field, /required=""/);
  }
});

test("Section: inset pads 16 and spaces its heading 16; not inset, 8", () => {
  const inset = renderToStaticMarkup(createElement(Section, { children: "rows", title: "Sender" }));
  assert.ok(hasAll(classesOf(inset, "section"), "p-4"));
  assert.ok(hasAll(classesOf(inset, "h2"), "uppercase", "mb-4"));
  assert.match(inset, />Sender<\/h2>rows<\/section>$/);
  const flush = renderToStaticMarkup(createElement(Section, { inset: false, level: 3, title: "File" }));
  assert.match(flush, /^<section><h3 /);
  assert.ok(hasAll(classesOf(flush, "h3"), "mb-2"));
  const editor = classesOf(renderToStaticMarkup(createElement(EditorSection, { children: null, title: "General" })), "section");
  assert.ok(hasAll(editor, "p-4", "border-b", "border-cms-line", "last:border-b-0"));
  // Settings tabs pad their sections differently; the override must survive the merge.
  const settings = classesOf(renderToStaticMarkup(createElement(EditorSection, { children: null, className: "px-0 py-6", title: "General" })), "section");
  assert.ok(hasAll(settings, "px-0", "py-6", "border-b"));
});

test("DetailRow: wide puts the label in a 180px column; compact puts the value right", () => {
  const wide = renderToStaticMarkup(createElement(DetailList, { children: createElement(DetailRow, { children: "Thandiwe Mokoena", label: "Name" }) }));
  assert.ok(hasAll(classesOf(wide, "dl"), "grid", "gap-2.5"));
  assert.ok(hasAll(classesOf(wide, "div"), "grid", "grid-cols-[11.25rem_minmax(0,1fr)]", "items-start", "gap-4"));
  assert.ok(hasAll(classesOf(wide, "dt"), "text-cms-muted"));
  assert.ok(hasAll(classesOf(wide, "dd"), "min-w-0", "break-words"));
  assert.match(wide, /<dt[^>]*>Name<\/dt><dd[^>]*>Thandiwe Mokoena<\/dd>/);
  const compact = renderToStaticMarkup(createElement(DetailList, { children: createElement(DetailRow, { children: "182 kB", label: "Size" }), layout: "compact" }));
  assert.ok(hasAll(classesOf(compact, "dl"), "gap-2"));
  assert.ok(hasAll(classesOf(compact, "div"), "flex", "justify-between", "gap-4"));
  assert.ok(hasAll(classesOf(compact, "dd"), "text-right", "break-words"));
});

// Overlays render through a portal, so these read the element trees the parts return.
type Tree = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
const tree = (node: unknown) => node as Tree;

test("MenuItems: danger items come after one separator, and each item keeps its handler", () => {
  const onDelete = () => {};
  const items = MenuItems({
    items: [
      { label: "Rename", onSelect: () => {} },
      { disabled: true, label: "Members", onSelect: () => {} },
      { danger: true, label: "Delete", onSelect: onDelete },
      { danger: true, label: "Archive", onSelect: () => {} }
    ]
  }).map((fragment) => (tree(fragment).props.children as unknown[]).filter(Boolean).map(tree));
  assert.deepEqual(items.map((parts) => parts.map((part) => (part.type === MenuSeparator ? "—" : part.props.children))), [["Rename"], ["Members"], ["—", "Delete"], ["Archive"]]);
  assert.equal(items[1][0].props.disabled, true);
  assert.equal(items[2][1].type, MenuItem);
  assert.equal(items[2][1].props.danger, true);
  assert.equal(items[2][1].props.onClick, onDelete);
});

test("MenuPopup and PopoverPopup pass placement to the positioner and the rest to the popup", () => {
  const anchor = { getBoundingClientRect: () => ({ x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0 }) };
  const menu = tree(tree(MenuPopup({ align: "start", anchor, "aria-label": "Role", children: "items", finalFocus: false, sideOffset: 10 })).props.children);
  assert.equal(menu.type, Menu.Positioner);
  assert.deepEqual([menu.props.align, menu.props.anchor, menu.props.sideOffset], ["start", anchor, 10]);
  const menuPopup = tree(menu.props.children);
  assert.equal(menuPopup.type, Menu.Popup);
  assert.deepEqual([menuPopup.props["aria-label"], menuPopup.props.finalFocus, menuPopup.props.children], ["Role", false, "items"]);

  const popover = tree(tree(PopoverPopup({ alignOffset: -34, anchor, "aria-label": "Add link", children: "body", className: "w-96", collisionPadding: 8, finalFocus: false })).props.children);
  assert.equal(popover.type, Popover.Positioner);
  assert.deepEqual([popover.props.align, popover.props.alignOffset, popover.props.anchor, popover.props.collisionPadding, popover.props.sideOffset], ["end", -34, anchor, 8, 4]);
  const popoverPopup = tree(popover.props.children);
  assert.equal(popoverPopup.type, Popover.Popup);
  assert.deepEqual([popoverPopup.props["aria-label"], popoverPopup.props.finalFocus], ["Add link", false]);
  assert.match(String(popoverPopup.props.className), /\bw-96\b/);
  assert.doesNotMatch(String(popoverPopup.props.className), /\bw-80\b/);
});

test("PopoverHeader is a plain bar, with a title that names the popup or other start content", () => {
  const titled = renderToStaticMarkup(createElement(Popover.Root, { open: true }, createElement(PopoverHeader, { end: "Reset", title: "Notifications" })));
  const untitled = renderToStaticMarkup(createElement(PopoverHeader, { start: "Sort by" }));
  for (const html of [titled, untitled]) assert.doesNotMatch(html, /<header|<footer/);
  assert.match(titled, /<h2[^>]*>Notifications<\/h2>.*Reset/);
  assert.match(untitled, /^<div class="[^"]*h-bar[^"]*">.*Sort by/);
});

function Harness({ children }: { children: ReactNode }) {
  const record = { id: "r1", publishStatus: "draft", createdAt: "c", modifiedAt: "m", values: { title: "Hello" }, liveValues: null };
  const collection = { id: "articles", label: "Articles", titleField: "title", fields: [{ key: "title", label: "Title", type: "text" }], listColumns: [], count: 1, queuedCount: 0 };
  const store = createStore({});
  const view = () => ({ collection, record, selectedId: "r1", isDirty: false, isSaving: false, hasConflict: false, saveIssue: null, saveIssueKind: null, fieldErrors: [], statusIssue: null, loadError: null, autosaves: false, uploadingField: null, autosave: { phase: "idle" }, differsFromLive: false });
  const source = { store, view, actions: {} } as never;
  return createElement(RecordEditor.Provider, { children: createElement(RecordEditor.Scope, { children }), source });
}

test("RecordEditor.Title and StatusLine pass DOM props and refs through (F7)", () => {
  const ref = createRef<HTMLDivElement>();
  const html = renderToStaticMarkup(
    createElement(
      Harness,
      null,
      createElement(RecordEditor.Title, { className: "extra-title", "data-testid": "title" } as never),
      createElement(RecordEditor.StatusLine, { className: "extra-line", "data-testid": "line", ref } as never, "Saved")
    )
  );
  assert.match(html, /data-testid="title"[^>]*>|class="[^"]*extra-title[^"]*"[^>]*data-testid="title"/);
  assert.match(html, /class="[^"]*extra-title/);
  assert.match(html, /data-record-heading/);
  assert.match(html, /data-testid="line"/);
  assert.match(html, /class="[^"]*extra-line/);
});
