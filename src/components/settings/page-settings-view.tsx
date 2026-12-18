import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { ArrowSquareOutIcon, UploadIcon } from "@phosphor-icons/react";
import { useClientSiteOrigin } from "../../cms/backend-context";
import type { CmsField, ImageField, PublishStatus } from "../../cms/types";
import { applyTitleTemplate, parseSchemaMarkup } from "../../cms/types";
import { isEditable } from "../../lib/records";
import { cn } from "../../lib/class-names";
import { ConfirmDialog, focusRing, ScrollArea, useToast } from "../atoms";
import { EditorSection, FieldControl } from "../editor";
import { SettingsHeader } from "../editor/settings-header";
import { SchemaMarkupField, SeoTextField } from "./page-settings/fields";
import { PageList } from "./page-settings/page-list";
import { SearchResultPreview, SocialCardPreview } from "./page-settings/previews";
import {
  absoluteUrl,
  canonicalFor,
  DESCRIPTION_LIMIT,
  imageSrc,
  text,
  TITLE_LIMIT,
  validateCanonicalUrl,
  validatePagePath
} from "./page-settings/seo";
import type { SiteDefaults } from "./page-settings/seo";
import { usePageSettings } from "./page-settings/use-page-settings";
import type { SettingsViewProps } from "./index";
import { pageSettingsImport } from "../import/area-imports";

const ImportScreen = lazy(() => import("../import/import-screen").then((module) => ({ default: module.ImportScreen })));


const noop = () => {};

/**
 * Per-page SEO for the site's static routes (Webflow's "Page settings"): a
 * page list on the left, the selected page's settings in the middle, and
 * live search/social previews on the right, rendered through the sitewide
 * title template and default share image.
 */
export function PageSettingsView({
  collection, initialRecordId, onDirtyChange, onSaved, onSelectionChange
}: SettingsViewProps) {
  const settings = usePageSettings(collection, { initialRecordId, onDirtyChange, onSaved });
  const { draft, isDirty, isSaving, pages, selectedId } = settings;
  useEffect(() => {
    onSelectionChange?.(selectedId);
    return () => onSelectionChange?.(null);
  }, [onSelectionChange, selectedId]);
  const toast = useToast();
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  // Required-but-empty errors only appear once a save has been attempted;
  // format errors (bad path, bad JSON) show as they're typed.
  const [showRequired, setShowRequired] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const editable = isEditable(collection);

  async function importPages(rows: Parameters<typeof settings.importPages>[0]) {
    const result = await settings.importPages(rows);
    setIsImportOpen(false);
    const notice = pageSettingsImport.notice(result.records.length, result.unmatched);
    window.setTimeout(() => toast.push({ tone: "success", ...notice, duration: 6000 }), 0);
  }

  function guard(action: () => void) {
    if (isDirty) {
      setPendingAction(() => action);
    } else {
      action();
    }
  }

  function selectPage(pageId: string) {
    if (pageId === selectedId) {
      return;
    }

    guard(() => {
      setShowRequired(false);
      settings.selectPage(pageId);
    });
  }

  const values = draft?.values ?? {};
  const pageName = text(values, "pageName");
  const pagePath = text(values, "pagePath");
  const otherPaths = pages.filter((page) => page.id !== draft?.id).map((page) => text(page.values, "pagePath"));
  const nameError = showRequired && !pageName.trim() ? "A page name is required." : null;
  const rawPathError = validatePagePath(pagePath, otherPaths);
  const pathError = rawPathError && (pagePath || showRequired) ? rawPathError : null;
  const canonicalError = validateCanonicalUrl(text(values, "canonicalUrl"));
  const schemaResult = parseSchemaMarkup(text(values, "schemaMarkup"));
  const blockingErrors = [
    !pageName.trim() ? "page name" : null,
    rawPathError ? "page path" : null,
    canonicalError ? "canonical URL" : null,
    schemaResult.ok ? null : "schema markup"
  ].filter((item): item is string => item !== null);

  // The "check this page" toast: one at a time, closed once the page is valid or another page opens.
  const formRef = useRef<HTMLDivElement>(null);
  const blockedToast = useRef<string | null>(null);
  const isBlocked = blockingErrors.length > 0;
  useEffect(() => {
    if (isBlocked && draft) return;
    const id = blockedToast.current;
    if (!id) return;
    blockedToast.current = null;
    window.setTimeout(() => toast.dismiss(id), 0);
  }, [draft, isBlocked, toast]);

  function showInvalidField() {
    const field = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.scrollIntoView({ block: "center" });
    field?.focus({ preventScroll: true });
  }

  async function handleSave(nextStatus?: Exclude<PublishStatus, "published">) {
    // Unpublishing may carry an unfinished page; a page that's saved or queued must be complete and valid.
    if (blockingErrors.length > 0 && nextStatus !== "not_published") {
      setShowRequired(true);
      const options = {
        tone: "error" as const,
        emphasis: "tinted" as const,
        title: "Check this page’s settings",
        description: `Fix the ${blockingErrors.join(", ")} before saving.`,
        actions: [{ label: "Show field", onClick: showInvalidField }],
        onClose: () => {
          blockedToast.current = null;
        }
      };
      // Base UI's toast manager flushes synchronously; defer it out of React's update.
      window.setTimeout(() => {
        if (blockedToast.current) toast.update(blockedToast.current, options);
        else blockedToast.current = toast.push(options);
        showInvalidField();
      }, 0);
      return;
    }

    const saved = await settings.save(nextStatus);
    if (saved) {
      setShowRequired(false);
    }
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <PageList isLoading={settings.isLoading} onSelect={(pageId) => (isImportOpen ? undefined : selectPage(pageId))} pages={pages} selectedId={selectedId} />

      {isImportOpen ? (
        <Suspense fallback={<div className="flex-1" />}>
          <ImportScreen
            collection={collection}
            existing={pages}
            fieldCopy={pageSettingsImport.fieldCopy}
            fieldKeys={pageSettingsImport.fieldKeys}
            intro={pageSettingsImport.intro}
            match={pageSettingsImport.match}
            noun={pageSettingsImport.noun}
            onClose={() => setIsImportOpen(false)}
            onImport={importPages}
            title={pageSettingsImport.title}
            verb={pageSettingsImport.verb}
          />
        </Suspense>
      ) : draft ? (
        <section
          aria-label={`${pageName || "Untitled page"} settings`}
          className="flex min-h-0 min-w-0 flex-1 flex-col bg-cms-bg"
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
              event.preventDefault();
              if (editable && isDirty && !isSaving) void handleSave();
            }
          }}
        >
          {/* Same header as a record: the page's name and save state, then the publish actions —
              Save keeps a draft; Queue to publish / Move to draft / Unpublish / Revert to live are explicit.
              The URL is a read-only field in the form, not a chip here. */}
          <SettingsHeader
            editor={{ collection, onSave: handleSave, settings }}
            more={editable ? [{ label: "Import page settings", icon: <UploadIcon aria-hidden="true" className="size-4" />, onSelect: () => guard(() => { if (isDirty) void settings.discard(); setIsImportOpen(true); }) }] : undefined}
            title={pageName || "Untitled page"}
          />

          <div className="flex min-h-0 flex-1">
            <ScrollArea className="min-h-0 min-w-0 flex-1" viewportClassName="[overflow-anchor:none]">
              {/* Same readable column as the record editor (RecordEditorLayout.Body). */}
              <div className="w-full" ref={formRef}>

                <PageSettingsForm
                  canonicalError={canonicalError}
                  editable={editable}
                  fields={collection.fields}
                  nameError={nameError}
                  onUpdateValue={settings.updateValue}
                  onUpload={settings.uploadAsset}
                  pathError={pathError}
                  record={draft}
                  site={settings.site}
                  uploadingField={settings.uploadingField}
                />
              </div>
            </ScrollArea>
          </div>
        </section>
      ) : (
        <div className="grid min-w-0 flex-1 place-items-center p-8 text-center">
          <p className="m-0 text-ui text-cms-subtle">
            {settings.isLoading ? "Loading pages…" : pages.length === 0 ? "Add a page to edit its SEO settings." : "Select a page to edit its settings."}
          </p>
        </div>
      )}

      <ConfirmDialog
        confirmLabel="Discard"
        description="You have unsaved changes to this page. Discard them?"
        onConfirm={() => pendingAction?.()}
        onOpenChange={(open) => {
          if (!open) {
            setPendingAction(null);
          }
        }}
        open={pendingAction !== null}
        title="Discard unsaved changes?"
      />
    </div>
  );
}

type PageSettingsFormProps = {
  canonicalError: string | null;
  editable: boolean;
  fields: CmsField[];
  nameError: string | null;
  onUpdateValue: (fieldKey: string, value: string) => void;
  onUpload: ReturnType<typeof usePageSettings>["uploadAsset"];
  pathError: string | null;
  record: NonNullable<ReturnType<typeof usePageSettings>["draft"]>;
  site: SiteDefaults;
  uploadingField: string | null;
};

function PageSettingsForm({
  canonicalError,
  editable,
  fields,
  nameError,
  onUpdateValue,
  onUpload,
  pathError,
  record,
  site,
  uploadingField
}: PageSettingsFormProps) {
  const siteUrl = useClientSiteOrigin();
  const values = record.values;
  const pageName = text(values, "pageName");
  const pagePath = text(values, "pagePath");
  const metaTitle = text(values, "metaTitle");
  const metaDescription = text(values, "metaDescription");
  const titleFallback = metaTitle || pageName;
  const descriptionFallback = metaDescription || site.defaultMetaDescription;
  const renderedTitle = applyTitleTemplate(site.titleTemplate, titleFallback);
  const pageUrl = absoluteUrl(text(values, "canonicalUrl") || pagePath || "/", siteUrl);
  const searchTitle = text(values, "searchTitle") || renderedTitle;
  const searchDescription = text(values, "searchDescription") || descriptionFallback;
  const socialTitle = text(values, "ogTitle") || titleFallback;
  const socialDescription = text(values, "ogDescription") || descriptionFallback;
  const socialImage = imageSrc(text(values, "ogImage")) || site.defaultOgImage;

  // Labels and help come from the registry when it defines the field; the
  // fallbacks keep the form usable against an older registry.
  function label(key: string, fallback: string): string {
    return fields.find((field) => field.key === key)?.label ?? fallback;
  }

  function imageField(key: string, fallbackLabel: string, helpText: string): ImageField {
    const found = fields.find((field) => field.key === key);
    const base: ImageField =
      found?.type === "image" ? (found as ImageField) : { key, label: fallbackLabel, type: "image", bucket: "cms-assets", accept: "image/*" };
    return { ...base, helpText };
  }

  const bind = (key: string) => ({
    onChange: (value: string) => onUpdateValue(key, value),
    value: text(values, key)
  });

  const renderImage = (field: ImageField) => (
    <FieldControl
      field={field}
      onAssetUpload={onUpload}
      onGalleryItemUpload={noop}
      onGalleryUpload={noop}
      onUpdateValue={(key, value) => onUpdateValue(key, typeof value === "string" ? value : "")}
      liveValue={record.liveValues ? record.liveValues[field.key] : undefined}
      readOnly={!editable}
      recordId={record.id}
      uploadingField={uploadingField}
      value={record.values[field.key]}
    />
  );

  const siteImageHint = site.defaultOgImage ? "Leave empty to use the site’s default share image." : "Recommended 1200 × 630.";

  return (
    <fieldset className="m-0 min-w-0 border-0 p-0" disabled={!editable}>
      <EditorSection level={3} title="Page">
        <SeoTextField {...bind("pageName")} error={nameError} hint="Only shown in the CMS." label={label("pageName", "Page name")} required />
        <PageUrlField error={pathError} path={pagePath} siteUrl={siteUrl} />
      </EditorSection>

      <EditorSection level={3} title="SEO">
        <SeoTextField
          {...bind("metaTitle")}
          countValue={renderedTitle}
          hint={site.titleTemplate ? `Shown as “${renderedTitle}”. The count includes the site title template.` : "The title tag for browser tabs and search results."}
          label={label("metaTitle", "Title tag")}
          limit={TITLE_LIMIT}
          placeholder={pageName}
        />
        <SeoTextField
          {...bind("metaDescription")}
          countValue={metaDescription}
          hint={metaDescription || !site.defaultMetaDescription ? "The snippet under the title in search results." : "Leave empty to use the site’s default description."}
          label={label("metaDescription", "Meta description")}
          limit={DESCRIPTION_LIMIT}
          multiline
          placeholder={site.defaultMetaDescription || "Summarize this page in a sentence or two."}
        />
        <SeoTextField
          {...bind("canonicalUrl")}
          error={canonicalError}
          hint="Leave empty to use this page’s own URL. Set it only when another URL is the primary copy."
          label={label("canonicalUrl", "Canonical URL")}
          placeholder={pagePath ? canonicalFor(pagePath, siteUrl) : undefined}
        />
      </EditorSection>

      <EditorSection level={3} title="Open Graph">
        <p className="-mt-1 mb-3 text-ui leading-5 text-cms-subtle">How this page looks when it’s shared on social platforms and in messages.</p>
        <SeoTextField
          {...bind("ogTitle")}
          countValue={text(values, "ogTitle") || titleFallback}
          hint="Leave empty to use the meta title."
          label={label("ogTitle", "Open Graph title")}
          limit={TITLE_LIMIT}
          placeholder={titleFallback}
        />
        <SeoTextField
          {...bind("ogDescription")}
          countValue={text(values, "ogDescription")}
          hint="Leave empty to use the meta description."
          label={label("ogDescription", "Open Graph description")}
          limit={DESCRIPTION_LIMIT}
          multiline
          placeholder={descriptionFallback}
        />
        {renderImage(imageField("ogImage", "Open Graph image", siteImageHint))}
        <SocialCardPreview description={socialDescription} imageSrc={socialImage} title={socialTitle} url={pageUrl} />
      </EditorSection>

      <EditorSection level={3} title="Search">
        <p className="-mt-1 mb-3 text-ui leading-5 text-cms-subtle">Overrides for how this page is listed in search results.</p>
        <SeoTextField
          {...bind("searchTitle")}
          hint="Leave empty to use the title tag."
          label={label("searchTitle", "Search title")}
          placeholder={titleFallback}
        />
        <SeoTextField
          {...bind("searchDescription")}
          hint="Leave empty to use the meta description."
          label={label("searchDescription", "Search description")}
          multiline
          placeholder={descriptionFallback}
        />
        {renderImage(imageField("searchImage", "Search image", "Leave empty to use the Open Graph image."))}
        <SearchResultPreview
          description={searchDescription}
          faviconSrc={site.favicon}
          siteName={site.siteName}
          title={searchTitle}
          url={pageUrl}
        />
      </EditorSection>

      <EditorSection level={3} title="Schema markup">
        <SchemaMarkupField key={record.id} readOnly={!editable} {...bind("schemaMarkup")} />
      </EditorSection>
    </fieldset>
  );
}

/**
 * The page's address. The site's code sets the route, so it's a link to the
 * live page rather than an input; a stored route that isn't valid still shows
 * its error, since it blocks saving.
 */
function PageUrlField({ error, path, siteUrl }: { error: string | null; path: string; siteUrl: string | undefined }) {
  const hintId = useId();
  const errorId = useId();
  const address = path && !error && siteUrl !== "" ? canonicalFor(path, siteUrl) : null;
  const chipClass = "flex h-6 min-w-0 items-center gap-1.5 rounded-cms bg-cms-surface px-2 font-mono text-ui text-cms-subtle";
  return (
    <div className="mb-4 grid gap-1.5 last:mb-0">
      <span className="text-ui font-medium text-cms-text">URL</span>
      <span className="-mt-1 text-ui leading-5 text-cms-subtle" id={hintId}>Set by the site’s code. Open it to see the live page.</span>
      {address ? (
        <a aria-describedby={hintId} className={cn(chipClass, "transition-colors hover:bg-cms-raised hover:text-cms-text", focusRing)} href={address} rel="noreferrer" target="_blank">
          <ArrowSquareOutIcon aria-hidden="true" className="shrink-0" size={12} />
          <span className="truncate">{address}</span>
        </a>
      ) : (
        <span aria-describedby={error ? errorId : hintId} className={chipClass}>
          <span className="truncate">{path || "No route yet"}</span>
        </span>
      )}
      {error ? <span className="text-ui text-cms-danger" id={errorId}>{error}</span> : null}
    </div>
  );
}
