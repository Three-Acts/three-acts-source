import type { ApiFetch } from "@three-acts/sdk/auth";
import { displayLocale } from "@three-acts/sdk/content";
import type { CmsCollection, CmsRecord, PublishStatus } from "../../cms/types";

export type PreviewTarget = { collectionId: string; recordId: string };
export type PreviewRequest = { target?: PreviewTarget; path?: string };
export type PreviewItem = {
  path: string;
  label: string;
  kind: "page" | "cms";
  publishStatus?: PublishStatus;
  collectionId?: string;
  collectionLabel?: string;
};
export type PreviewChoice = PreviewItem & { group: string; position?: string };
type PreviewRuntime = { modules: Record<string, string>; scripts: string[] };
export type PreviewPage = { runtime?: PreviewRuntime; html: string; path: string; paths: string[]; pages?: PreviewItem[]; assetOrigin: string; mediaOrigin?: string };

// System routes (e.g. checkout) may have no editor record. Older renderers
// also returned paths alone. Never expose a raw route or infer a status.
const systemNames = new Map([
  ["/", "Home"], ["/blog", "Journal"], ["/faq", "FAQ"], ["/licenses", "Licences"],
  ["/account/password", "Reset password"], ["/checkout/complete", "Order confirmation"]
]);

function fallbackName(path: string, faqName: string) {
  // FAQ editions are generated pages, not individual question records. Match
  // Web's native language label and keep them beside the named Source page.
  const tag = /^\/faq\/([^/]+)$/.exec(path)?.[1];
  const language = tag && displayLocale(tag);
  if (language) {
    const label = new Intl.DisplayNames(language, { type: "language", fallback: "none" }).of(new Intl.Locale(language).baseName);
    return `${faqName} · ${label || "Translation"}`;
  }
  const words = path.split("/").filter(Boolean).at(-1)?.replace(/[-_.~]+/g, " ").trim();
  return systemNames.get(path) ?? (words ? words[0].toUpperCase() + words.slice(1) : "Untitled page");
}

function displayName(label: string | undefined, fallback: string) {
  const name = label?.trim();
  return name && !/(?:^|\s)(?:https?:\/\/|www\.|\/[\w/])/i.test(name) && name !== "/" ? name : fallback;
}

function groupBy<T>(items: T[], key: (item: T) => string | null) {
  const groups = new Map<string | null, T[]>();
  for (const item of items) {
    const id = key(item);
    const group = groups.get(id);
    if (group) group.push(item);
    else groups.set(id, [item]);
  }
  return [...groups.values()];
}

/** Number only identical names. The identity remains the path, even when two
 * collections use the same display label or several records share a title. */
function positions<T>(items: T[], name: (item: T) => string) {
  const byName = groupBy(items, item => name(item).toLowerCase());
  const positions = new Map<T, string>();
  for (const siblings of byName) {
    if (siblings.length > 1) siblings.forEach((item, i) => positions.set(item, `${i + 1} of ${siblings.length}`));
  }
  return positions;
}

/** Paths are opaque option values. Group by registry identity, never a guessed route prefix. */
export function previewItems({ paths, pages }: Pick<PreviewPage, "paths" | "pages">): PreviewChoice[] {
  const byPath = new Map(pages?.map(item => [item.path, item]));
  const faqName = displayName(byPath.get("/faq")?.label, "FAQ");
  const items = paths.map((path): PreviewItem => {
    const item = byPath.get(path);
    return item ? { ...item, label: displayName(item.label, "Untitled") } : { path, label: fallbackName(path, faqName), kind: "page" };
  });
  const groups = groupBy(items, item => item.kind === "page" ? null : item.collectionId ?? "");
  function heading([item]: PreviewItem[]) {
    return item.kind === "page" ? "Static pages" : displayName(item.collectionLabel, "CMS items");
  }
  groups.sort((a, b) => Number(a[0].kind === "cms") - Number(b[0].kind === "cms") ||
    heading(a).localeCompare(heading(b)) || (a[0].collectionId ?? "").localeCompare(b[0].collectionId ?? ""));
  const numbers = positions(groups, heading);
  return groups.flatMap(group => {
    const label = [heading(group), numbers.get(group)].filter(Boolean).join(" · ");
    group.sort((a, b) => Number(b.path === "/") - Number(a.path === "/") || a.label.localeCompare(b.label));
    const duplicates = positions(group, item => item.label);
    return group.map(item => ({ ...item, group: label, position: duplicates.get(item) }));
  });
}

type PreviewSession = {
  selectedId: string | null;
  collection?: { id: string };
  record: { id: string } | null;
  isDirty: boolean;
  isSaving: boolean;
  hasConflict: boolean;
  uploadingField: string | null;
};

/** Flush waits for uploads and any edits made during the save. Only trust the resulting server ID. */
export async function preparePreview(
  flush: () => Promise<boolean>, read: () => PreviewSession, targetRecord: boolean
): Promise<PreviewTarget | undefined> {
  if (!await flush()) throw new Error("Save the open record before previewing.");
  const current = read();
  if (current.isDirty || current.isSaving || current.hasConflict || current.uploadingField !== null) {
    throw new Error("The open record still has pending edits.");
  }
  if (!targetRecord || !current.selectedId) return;
  if (!current.collection || current.record?.id !== current.selectedId) throw new Error("The record is still loading.");
  return { collectionId: current.collection.id, recordId: current.record.id };
}

function validPath(path: unknown): path is string {
  return typeof path === "string" && path.startsWith("/") && !path.startsWith("//") && !/[?#\\\s]/.test(path);
}

function safeOrigin(value: string, local = false) {
  const url = new URL(value);
  const loopback = local && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !loopback) || url.origin !== value || !/^[a-z0-9.:/[\]-]+$/i.test(value)) {
    throw new Error("Invalid preview asset origin.");
  }
  return url.origin;
}

export async function requestPreview(apiFetch: ApiFetch, request: PreviewRequest, signal: AbortSignal): Promise<PreviewPage> {
  const page = await apiFetch<PreviewPage>("/cms/preview", {
    method: "POST",
    body: JSON.stringify(request),
    cache: "no-store",
    signal
  });
  return validatePreview(page, request);
}

export function validatePreview(page: PreviewPage, request: PreviewRequest) {
  if (!page || typeof page.html !== "string" || !page.html.trim() || !validPath(page.path) ||
      !Array.isArray(page.paths) || !page.paths.every(validPath) || !page.paths.includes(page.path) ||
      (request.path && page.path !== request.path)) {
    throw new Error("Invalid preview response.");
  }
  if (page.pages !== undefined) {
    const available = new Set(page.paths);
    if (!Array.isArray(page.pages) || !page.pages.every(item => item && available.delete(item.path) &&
      (item.kind === "page" || item.kind === "cms") && typeof item.label === "string" && item.label.trim() &&
      ((item.collectionId === undefined && item.collectionLabel === undefined) ||
        (item.kind === "cms" && typeof item.collectionId === "string" && item.collectionId.trim() &&
          typeof item.collectionLabel === "string" && item.collectionLabel.trim())) &&
      item.publishStatus && ["draft", "queued_to_publish", "published", "not_published"].includes(item.publishStatus))) {
      throw new Error("Invalid preview pages.");
    }
  }
  if (page.runtime !== undefined) {
    const runtime = page.runtime;
    if (!runtime || !runtime.modules || typeof runtime.modules !== "object" || Array.isArray(runtime.modules) ||
        !Object.entries(runtime.modules).every(([path, source]) => /^\/_astro\/(?:[\w-]+\/)*[\w.-]+\.m?js$/.test(path) &&
          !path.includes("..") && typeof source === "string" && /^[A-Za-z0-9+/]+={0,2}$/.test(source) && source.length % 4 === 0) ||
        !Array.isArray(runtime.scripts) || !runtime.scripts.every(script => typeof script === "string" && !/<\/script/i.test(script))) {
      throw new Error("Invalid preview runtime.");
    }
  }
  return page;
}

export function previewPolicy({ assetOrigin, mediaOrigin }: Pick<PreviewPage, "assetOrigin" | "mediaOrigin">, nonce?: string) {
  if (nonce && !/^[a-f0-9]{32}$/.test(nonce)) throw new Error("Invalid preview nonce.");
  const origin = safeOrigin(assetOrigin, true);
  const images = mediaOrigin ? origin + " " + safeOrigin(mediaOrigin) : origin;
  return [
    "default-src 'none'", nonce ? "script-src 'nonce-" + nonce + "' blob:" : "script-src 'none'", "frame-src 'none'", "object-src 'none'", "connect-src 'none'",
    "form-action 'none'", "base-uri " + origin, "style-src 'unsafe-inline'", "font-src data: " + origin,
    "img-src data: " + images
  ].join("; ");
}

/** This site has nothing that renders drafts, so its staging site shows them instead. */
export function lacksRenderer(error: unknown): boolean {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  return code === "preview_unconfigured" || code === "local_preview_unconfigured";
}

/** The page a saved record appears on. The home page when the record has none of its own. */
export function recordPath(collection?: CmsCollection, values: CmsRecord["values"] = {}): string {
  if (collection?.settingsView === "pages") return validPath(values.pagePath) ? values.pagePath : "/";
  const field = collection?.fields.find((candidate) => candidate.type === "slug");
  const prefix = field?.type === "slug" ? field.urlPrefix?.replace(/^(?:https?:\/\/)?[^/]*/i, "") : undefined;
  const slug = field && values[field.key];
  const path = prefix && slug ? prefix + String(slug) : "/";
  return validPath(path) ? path : "/";
}

export function previewProblem(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  switch (code) {
    case "local_preview_unconfigured":
      return { title: "Local preview is unavailable", detail: "Run Source on localhost with the three-acts-web checkout and its dependencies installed alongside it." };
    case "preview_unconfigured":
      return { title: "Draft preview isn’t set up", detail: "Ask your site administrator to connect this website’s preview renderer." };
    case "preview_page_missing":
      return { title: "No preview for this page", detail: "Check the saved page address or preview the home page.", home: true };
    case "preview_busy":
      return { title: "Preview is busy", detail: "Another draft is being rendered. Try again in a moment." };
    case "timeout":
      return { title: "Preview took too long", detail: "Try again in a moment. Your saved draft is still available." };
    case "unauthorized":
    case "forbidden":
      return { title: "Preview access required", detail: "Check your sign-in and access to this site." };
    default:
      return { title: "Couldn’t load the draft preview", detail: "Try again or return to the editor to check your saved draft." };
  }
}
