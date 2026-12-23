import { collectionRegistry } from "../../../cms/registry";
import type { CmsCollection, CmsRecord, CmsRecordValue, PageRouteManifest } from "../../../cms/types";
import { applyTitleTemplate, parseImageValue } from "../../../cms/types";

/** Where search engines start truncating, roughly. Hints only — never enforced. */
export const TITLE_LIMIT = 60;
export const DESCRIPTION_LIMIT = 160;

/** The sitewide values a page's settings fall back to. Every field may be empty. */
export type SiteDefaults = {
  siteName: string;
  titleTemplate: string;
  canonicalOrigin?: string;
  defaultMetaDescription: string;
  /** Resolved image URL (not the stored `ImageValue` JSON). */
  defaultOgImage: string;
  favicon: string;
};

export const EMPTY_SITE_DEFAULTS: SiteDefaults = {
  siteName: "",
  titleTemplate: "",
  defaultMetaDescription: "",
  defaultOgImage: "",
  favicon: ""
};

/**
 * The site origin the registry's slug fields already preview under
 * (`urlPrefix: "threeacts.dev/blog/"` → `https://threeacts.dev`), so page
 * URLs and slug URLs show the same host. Empty when no slug names one.
 */
export function registrySiteOrigin(collections: readonly Pick<CmsCollection, "fields">[]): string {
  for (const collection of collections) {
    for (const field of collection.fields) {
      const host = field.type === "slug" ? field.urlPrefix?.replace(/^https?:\/\//, "").split("/")[0] : undefined;
      if (host) {
        return `https://${host}`;
      }
    }
  }
  return "";
}

/**
 * Origin the canonical URL defaults to. The CMS never builds the public site,
 * so this is only for previews: an explicit `VITE_SITE_URL` wins, otherwise
 * the host the slug previews use.
 */
const configuredSiteUrl = typeof import.meta.env?.VITE_SITE_URL === "string" ? import.meta.env.VITE_SITE_URL : "";
export const SITE_URL = (configuredSiteUrl || registrySiteOrigin(collectionRegistry) || "https://example.com").replace(/\/+$/, "");

export function text(values: Record<string, CmsRecordValue>, key: string): string {
  const value = values[key];
  return typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
}

/** Resolves an image field's stored value (ImageValue JSON or legacy URL) to a URL. */
export function imageSrc(value: CmsRecordValue): string {
  return parseImageValue(typeof value === "string" ? value : "")?.src ?? "";
}

export function readSiteDefaults(record: CmsRecord | null): SiteDefaults {
  if (!record) {
    return EMPTY_SITE_DEFAULTS;
  }

  return {
    siteName: text(record.values, "siteName"),
    titleTemplate: text(record.values, "titleTemplate"),
    defaultMetaDescription: text(record.values, "defaultMetaDescription"),
    defaultOgImage: imageSrc(record.values.defaultOgImage),
    favicon: imageSrc(record.values.favicon)
  };
}

/** Match Web's canonical and og:url resolution. A live link still uses the serving host. */
export function previewUrl(urlOrPath: string, siteUrl?: string, canonicalOrigin?: string): string {
  const base = canonicalOrigin ?? siteUrl ?? SITE_URL;
  if (!base || !urlOrPath.startsWith("/")) return urlOrPath;
  try {
    return new URL(urlOrPath, base).href;
  } catch {
    // Keep an unfinished canonical visible while the editor types.
    return urlOrPath;
  }
}

export function canonicalFor(path: string, siteUrl = SITE_URL): string {
  return `${siteUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

/** `https://example.com/blog/post` → `example.com › blog › post`, like a search result. */
export function breadcrumbUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split("/").filter(Boolean);
    return [parsed.host, ...segments].join(" › ");
  } catch {
    return url;
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Inline validation for the page path; `null` when it's fine. */
export function validatePagePath(path: string, otherPaths: string[]): string | null {
  if (!path) {
    return "A page path is required.";
  }

  if (!path.startsWith("/")) {
    return "Start the path with “/”, e.g. /about.";
  }

  if (/\s/.test(path)) {
    return "Paths can’t contain spaces. Use hyphens instead.";
  }

  if (/[?#]/.test(path)) {
    return "Leave out query strings and anchors.";
  }

  if (path.length > 1 && path.endsWith("/")) {
    return "Remove the trailing slash.";
  }

  if (otherPaths.includes(path)) {
    return "Another page already uses this path.";
  }

  return null;
}

export function validateCanonicalUrl(url: string): string | null {
  if (!url) {
    return null;
  }

  if (url.startsWith("/")) {
    return /\s/.test(url) ? "Paths can’t contain spaces." : null;
  }

  return /^https?:\/\/[^\s]+$/i.test(url) ? null : "Use a full URL (https://…) or a path starting with “/”.";
}

export type PageRoute = PageRouteManifest["routes"][number];

/**
 * Match staticPageMeta then resolveSeo. A page name belongs to the CMS alone.
 * The `search*` values come from an earlier version of Source; the website
 * still falls back to them, so the preview does too.
 */
export function pagePreview(values: CmsRecord["values"], template: string, route?: PageRoute) {
  const title = text(values, "metaTitle") || text(values, "searchTitle") || route?.title || "";
  const description = text(values, "metaDescription") || text(values, "searchDescription") || route?.description || "";
  return {
    title,
    renderedTitle: title ? applyTitleTemplate(template, title) : "",
    description,
    socialTitle: text(values, "ogTitle") || title,
    socialDescription: text(values, "ogDescription") || description,
    /** The page's own share image; empty means the site's default. */
    image: imageSrc(text(values, "ogImage")) || imageSrc(text(values, "searchImage"))
  };
}
