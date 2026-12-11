import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AlertTriangle, Settings2 } from "lucide-react";
import { cn } from "../../lib/class-names";
import { useCmsBackend } from "../../cms/backend-context";
import type { CmsField, ImageField } from "../../cms/types";
import { parseSchemaMarkup } from "../../cms/types";
import { checkAnalyticsId, isAnalyticsProvider } from "@three-acts/authoring/cms";
import { formatDateTime } from "../../lib/format";
import { useSettingsRecord } from "../../hooks/use-settings-record";
import { SettingsHeader } from "../editor/settings-header";
import { Button, ConfirmDialog, FormField, NavItem, ScrollArea, StatusBadge, Textarea } from "../atoms";
import { EditorSection, FieldControl } from "../editor";
import { Fact, FactList } from "./fact-list";
import * as SitePanel from "../site/site-panel";
import { SETTINGS_SECTIONS, settingsSectionFromHash, type SettingsSection } from "../site/site-areas";
import { FaviconPicker } from "./favicon-picker";
import type { SettingsViewProps } from "./index";
import { PublishingSettings } from "./publishing-settings";
import { RedirectSettingsView } from "./redirect-settings-view";

type FieldGroup = { title: string; keys: string[] };

/**
 * The site-settings record, split over two pages that share one draft and one
 * Save. Unknown keys are skipped; fields no group lists land in General's "Other".
 */
const RECORD_PAGES: Record<"general" | "analytics", FieldGroup[]> = {
  general: [
    { title: "General", keys: ["siteName", "locale"] },
    { title: "Brand", keys: ["favicon"] }
  ],
  analytics: [
    { title: "Analytics", keys: ["analyticsProvider", "analyticsId", "analyticsConsent"] },
    { title: "Search engines", keys: ["defaultMetaDescription", "allowIndexing"] },
    { title: "Social", keys: ["defaultOgImage", "twitterHandle"] }
  ]
};

const SCHEMA_KEY = "schemaMarkup";
const HIDDEN_KEYS = new Set(["titleTemplate"]);
const ANALYTICS_KEYS = { provider: "analyticsProvider", id: "analyticsId", consent: "analyticsConsent" } as const;
const ignoreDirtyChange = () => {};

/** The ID field's words follow the provider: each names it differently. */
const ANALYTICS_ID_COPY: Record<string, { label: string; helpText: string; noun: string }> = {
  ga4: { label: "Measurement ID", helpText: "From the GA4 data stream, e.g. G-XXXXXXXXXX.", noun: "Measurement ID" },
  plausible: { label: "Site domain", helpText: "The domain the site is added under in Plausible, e.g. example.com.", noun: "site domain" },
  fathom: { label: "Site ID", helpText: "For a custom site with a Fathom integration. The standard template supports Plausible and Google Analytics.", noun: "site ID" }
};

const isRecordPage = (section: SettingsSection): section is "general" | "analytics" => section === "general" || section === "analytics";

/** Keeps the section in the address (`#settings/publishing`) without adding history entries. */
function showSection(section: SettingsSection) {
  const hash = section === "general" ? "#settings" : `#settings/${section}`;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search + hash);
}

export function SiteSettingsView({
  analyticsEnabled = true,
  collection,
  onDirtyChange,
  onSaved,
  redirectCollection
}: SettingsViewProps & { analyticsEnabled?: boolean }) {
  const { data } = useCmsBackend();
  const settingsRecord = useSettingsRecord({ collection, onDirtyChange: ignoreDirtyChange, onSaved });
  const { draft, isDirty, lastSaved, load, reportError, save, updateValue, uploadAsset, uploadGallery, uploadGalleryItem, uploadingField } = settingsRecord;
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [activeSection, setActiveSection] = useState<SettingsSection>(() => {
    const requested = settingsSectionFromHash(window.location.hash);
    return requested === "redirects" && !redirectCollection ? "general" : requested;
  });
  const [nestedDirty, setNestedDirty] = useState(false);
  const [pendingSection, setPendingSection] = useState<SettingsSection | null>(null);
  // Each provider's ID while the provider is switched, so a GA4 ID never ends up under Plausible.
  const idByProvider = useRef<Record<string, string>>({});

  // General's hook remains mounted while another section is visible. Aggregate
  // its draft with the nested editor instead of letting two hooks overwrite the
  // workspace guard's one dirty flag.
  useEffect(() => onDirtyChange(isDirty || nestedDirty), [isDirty, nestedDirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  useEffect(() => showSection(activeSection), [activeSection]);

  function handleSectionChange(section: SettingsSection) {
    if (section === activeSection) return;
    // General and Analytics & SEO edit one draft, so moving between them keeps it;
    // leaving that draft (or the redirect editor) for another page asks first.
    const keepsDraft = isRecordPage(activeSection) && isRecordPage(section);
    if ((isDirty && !keepsDraft) || nestedDirty) {
      setPendingSection(section);
    } else {
      setActiveSection(section);
    }
  }

  const layoutProps = {
    activeSection,
    onSectionChange: handleSectionChange,
    showRedirects: Boolean(redirectCollection),
    navigationGuard: (
      <ConfirmDialog
        confirmLabel="Discard"
        description="You have unsaved changes in this section. Discard them and switch sections?"
        onConfirm={() => {
          load(lastSaved);
          setNestedDirty(false);
          if (pendingSection) setActiveSection(pendingSection);
        }}
        onOpenChange={(open) => {
          if (!open) setPendingSection(null);
        }}
        open={pendingSection !== null}
        title="Discard unsaved settings?"
      />
    )
  };

  // A singleton: whatever the collection holds first is the site's settings.
  useEffect(() => {
    let isMounted = true;

    data
      .listRecords(collection.id, { limit: 1 })
      .then(({ records }) => {
        if (isMounted) {
          load(records[0] ?? null);
        }
      })
      .catch((error) => {
        if (isMounted) {
          reportError(error, "Unable to load site settings");
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [collection.id, data, load, reportError]);

  if (activeSection === "redirects" && redirectCollection) {
    return (
      <SiteSettingsLayout {...layoutProps}>
        <RedirectSettingsView collection={redirectCollection} onDirtyChange={setNestedDirty} onSaved={onSaved} />
      </SiteSettingsLayout>
    );
  }

  if (activeSection === "publishing") {
    return (
      <SiteSettingsLayout {...layoutProps}>
        <PublishingSettings />
      </SiteSettingsLayout>
    );
  }

  const pageTitle = SETTINGS_SECTIONS.find(({ id }) => id === activeSection)?.label ?? collection.label;

  async function handleCreate() {
    setIsCreating(true);

    try {
      load(await data.createRecord(collection.id));
      onSaved();
    } catch (error) {
      reportError(error, "Unable to create site settings");
    } finally {
      setIsCreating(false);
    }
  }

  if (isLoading) {
    return (
      <SiteSettingsLayout {...layoutProps}>
        <SettingsShell title={pageTitle}>
        <div aria-busy="true" className="grid flex-1 place-items-center p-8 text-center">
          <p className="m-0 text-ui text-cms-subtle">Loading site settings…</p>
        </div>
        </SettingsShell>
      </SiteSettingsLayout>
    );
  }

  if (!draft) {
    return (
      <SiteSettingsLayout {...layoutProps}>
        <SettingsShell title={pageTitle}>
        <div className="grid flex-1 place-items-center p-8">
          <div className="grid max-w-sm justify-items-center gap-3 text-center">
            <span className="grid size-9 place-items-center rounded-cms-lg bg-cms-surface text-cms-muted shadow-cms-control">
              <Settings2 size={16} aria-hidden="true" />
            </span>
            <div className="grid gap-1">
              <p className="m-0 text-ui-lg font-semibold text-cms-text">No site settings yet</p>
              <p className="m-0 text-ui text-cms-subtle">
                Create them to set the site name, title template, and the SEO and social defaults every page falls back to.
              </p>
            </div>
            <Button disabled={isCreating} onClick={handleCreate} variant="primary">
              {isCreating ? "Creating…" : "Create site settings"}
            </Button>
          </div>
        </div>
        </SettingsShell>
      </SiteSettingsLayout>
    );
  }

  const fieldsByKey = new Map(collection.fields.map((field) => [field.key, field] as const));
  const page = isRecordPage(activeSection) ? activeSection : "general";
  const groupedKeys = new Set([...Object.values(RECORD_PAGES).flat().flatMap((group) => group.keys), SCHEMA_KEY, ...HIDDEN_KEYS]);
  const otherFields = page === "general" ? collection.fields.filter((field) => !groupedKeys.has(field.key)) : [];
  const schemaField = page === "analytics" ? fieldsByKey.get(SCHEMA_KEY) : undefined;
  const schemaText = String(draft.values[SCHEMA_KEY] ?? "");
  const schemaResult = parseSchemaMarkup(schemaText);
  const provider = String(draft.values[ANALYTICS_KEYS.provider] ?? "none") || "none";
  const analyticsIdCopy = analyticsEnabled && isAnalyticsProvider(provider) ? ANALYTICS_ID_COPY[provider] : undefined;
  const analyticsId =
    analyticsIdCopy && isAnalyticsProvider(provider) && fieldsByKey.has(ANALYTICS_KEYS.id)
      ? checkAnalyticsId(provider, String(draft.values[ANALYTICS_KEYS.id] ?? ""))
      : null;

  /** The field as this page shows it: the analytics ID renamed for its provider, and hidden (with consent) when there's no provider. */
  function presentedField(field: CmsField): CmsField | null {
    if (!analyticsEnabled && field.key === ANALYTICS_KEYS.provider) return null;
    if (field.key === ANALYTICS_KEYS.id || field.key === ANALYTICS_KEYS.consent) {
      if (!analyticsIdCopy) return null;
      if (field.key === ANALYTICS_KEYS.id) return { ...field, label: analyticsIdCopy.label, helpText: analyticsIdCopy.helpText, required: true };
    }
    return field;
  }

  function updateField(key: string, value: Parameters<typeof updateValue>[1]) {
    if (key === ANALYTICS_KEYS.provider && draft && value !== provider) {
      idByProvider.current[provider] = String(draft.values[ANALYTICS_KEYS.id] ?? "");
      updateValue(ANALYTICS_KEYS.id, idByProvider.current[String(value)] ?? "");
    }
    updateValue(key, value);
  }

  function renderField(field: CmsField) {
    // `draft` is non-null past the early returns above; re-narrow for the closure.
    if (!draft) {
      return null;
    }

    if (field.type === "image" && field.key === "favicon") {
      return (
        <FaviconPicker
          field={field}
          key={field.key}
          onUpload={(file) => void uploadAsset(field as ImageField, file)}
          uploading={uploadingField === field.key}
          value={draft.values[field.key]}
        />
      );
    }

    return (
      // The wrapper lets a blocked save find the field; it takes over the field's spacing (the field is its last child).
      <div className="mb-4 last:mb-0" data-settings-field={field.key} key={field.key}>
        <FieldControl
          field={field}
          onAssetUpload={uploadAsset}
          onGalleryItemUpload={uploadGalleryItem}
          onGalleryUpload={uploadGallery}
          onUpdateValue={updateField}
          liveValue={draft.liveValues ? draft.liveValues[field.key] : undefined}
          recordId={draft.id}
          uploadingField={uploadingField}
          value={draft.values[field.key]}
        />
      </div>
    );
  }

  function handleFormatSchema() {
    if (schemaResult.ok && schemaResult.value.length > 0) {
      const value = schemaResult.value.length === 1 ? schemaResult.value[0] : schemaResult.value;
      updateValue(SCHEMA_KEY, JSON.stringify(value, null, 2));
    }
  }

  // The API rejects invalid JSON-LD on every save, so block it here: the
  // header names the reason, and Save / Queue / ⌘S take the editor to the field
  // (on Analytics & SEO, where it lives). A provider with no ID is blocked the same way.
  const showOnAnalytics = (key: string, control: string) => () => {
    setActiveSection("analytics");
    // After the switch renders the field.
    window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(`[data-settings-field="${key}"] ${control}`);
      target?.scrollIntoView({ block: "center" });
      target?.focus({ preventScroll: true });
    }, 0);
  };
  const saveBlock = !schemaResult.ok
    ? {
        reason: "Fix the structured data before saving: it must be valid JSON-LD.",
        show: showOnAnalytics(SCHEMA_KEY, "textarea")
      }
    : analyticsId && analyticsIdCopy && !analyticsId.id
      ? {
          title: analyticsId.problem ? `Check the ${analyticsIdCopy.noun}` : `Add the ${analyticsIdCopy.noun}`,
          reason: analyticsId.problem ?? `Analytics needs the ${analyticsIdCopy.noun} to send page views. Add it, or set Provider to None.`,
          show: showOnAnalytics(ANALYTICS_KEYS.id, "input")
        }
      : null;

  return (
    <SiteSettingsLayout {...layoutProps}>
    <SettingsShell
      // Save stores a draft; publishing is the explicit Queue to publish action (never a side effect of Save).
      // ⌘S / Ctrl+S is handled by the header actions, from anywhere on the screen.
      header={
        <SettingsHeader
          editor={{ blocked: saveBlock, collection, onSave: (status) => save(status), settings: settingsRecord }}
          title={pageTitle}
        />
      }
      title={pageTitle}
    >
      <ScrollArea className="min-h-0 flex-1" viewportClassName="[overflow-anchor:none]">
        {/* Same readable column as the record editor (RecordEditorLayout.Body). */}
        <div className="w-full">
          {RECORD_PAGES[page].map((section) => {
            const fields = section.keys.flatMap((key) => {
              const field = fieldsByKey.get(key);
              const shown = field ? presentedField(field) : null;
              return shown ? [shown] : [];
            });

            return fields.length > 0 ? (
              <EditorSection key={section.title} title={section.title}>
                {fields.map(renderField)}
              </EditorSection>
            ) : null;
          })}

          {schemaField ? (
            <EditorSection title="Structured data">
              <div data-settings-field={SCHEMA_KEY}>
              <FormField description={schemaField.helpText} label={schemaField.label} required={schemaField.required}>
                <Textarea
                  aria-invalid={!schemaResult.ok || undefined}
                  className={cn(
                    "min-h-44 resize-y font-mono leading-5",
                    !schemaResult.ok && "border-cms-danger focus-visible:border-cms-danger"
                  )}
                  onChange={(event) => updateValue(SCHEMA_KEY, event.target.value)}
                  placeholder={'{\n  "@context": "https://schema.org",\n  "@type": "Organization",\n  "name": "Three Acts"\n}'}
                  spellCheck={false}
                  value={schemaText}
                />
                <div className="flex min-h-6 flex-wrap items-center justify-between gap-3">
                  {schemaResult.ok ? (
                    <span className="text-ui text-cms-subtle">
                      {schemaResult.value.length === 0
                        ? "No structured data."
                        : `Valid JSON-LD · ${schemaResult.value.length} object${schemaResult.value.length === 1 ? "" : "s"}`}
                    </span>
                  ) : (
                    <span className="inline-flex min-w-0 items-start gap-1.5 text-ui text-cms-danger" role="alert">
                      <AlertTriangle aria-hidden="true" className="mt-0.5 shrink-0" size={12} />
                      {schemaResult.error}
                    </span>
                  )}
                  <Button
                    className="shrink-0"
                    disabled={!schemaResult.ok || schemaResult.value.length === 0}
                    onClick={handleFormatSchema}
                    variant="ghost"
                  >
                    Format
                  </Button>
                </div>
              </FormField>
              </div>
            </EditorSection>
          ) : null}

          {otherFields.length > 0 ? <EditorSection title="Other">{otherFields.map(renderField)}</EditorSection> : null}

          <EditorSection title="Item details">
            <FactList>
              <Fact label="Publish status">
                <StatusBadge live={Boolean(draft.liveValues)} status={draft.publishStatus} />
              </Fact>
              <Fact label="Modified">
                <span className="tabular-nums">{formatDateTime(draft.modifiedAt)}</span>
              </Fact>
            </FactList>
          </EditorSection>
        </div>
      </ScrollArea>
    </SettingsShell>
    </SiteSettingsLayout>
  );
}

function SiteSettingsLayout({
  activeSection,
  children,
  navigationGuard,
  onSectionChange,
  showRedirects
}: {
  activeSection: SettingsSection;
  children: ReactNode;
  navigationGuard: ReactNode;
  onSectionChange: (section: SettingsSection) => void;
  showRedirects: boolean;
}) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <SitePanel.Root label="Settings sections" title="Settings">
        <SitePanel.List>
          {SETTINGS_SECTIONS.filter(({ id }) => id !== "redirects" || showRedirects).map((section) => (
            <NavItem active={activeSection === section.id} key={section.id} onSelect={() => onSectionChange(section.id)}>
              {section.label}
            </NavItem>
          ))}
        </SitePanel.List>
      </SitePanel.Root>
      {children}
      {navigationGuard}
    </div>
  );
}

/** The screen's frame. `header` replaces the plain title row (the publish header renders the title itself). */
function SettingsShell({ children, header, title }: { children: ReactNode; header?: ReactNode; title: string }) {
  return (
    <section aria-label={title} className="flex min-h-0 min-w-0 flex-1 flex-col bg-cms-bg">
      {header ?? <SettingsHeader title={title} />}
      {children}
    </section>
  );
}
