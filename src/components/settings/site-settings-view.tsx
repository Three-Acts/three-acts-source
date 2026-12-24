import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { WarningIcon } from "@phosphor-icons/react";
import { SchemaMarkupField } from "./page-settings/fields";
import { useCmsConnection, useSiteAdministration } from "../../cms/backend-context";
import type { CmsField, ImageField } from "../../cms/types";
import { parseSchemaMarkup } from "../../cms/types";
import { checkAnalyticsId, isAnalyticsProvider, validateFieldValue } from "@three-acts/authoring/cms";
import { discardPageCopy } from "../../lib/discard-copy";
import { formatDateTime } from "../../lib/format";
import { searchWarning } from "../../lib/search-warning";
import { isUnsaved, unsavedRecord } from "../../lib/unsaved-record";
import { useSettingsRecord } from "../../hooks/use-settings-record";
import { SettingsHeader } from "../editor/settings-header";
import { Button, ConfirmDialog, focusRing, NavItem, ScrollArea, Skeleton, StatusBadge, Tooltip } from "../atoms";
import { EditorSection, FieldControl } from "../editor";
import { Fact, FactList } from "./fact-list";
import * as SitePanel from "../site/site-panel";
import { SETTINGS_SECTIONS, settingsSectionFromHash, type SettingsSection } from "../site/site-areas";
import { ConfigPage } from "./config-page";
import { FaviconPicker } from "./favicon-picker";
import type { SettingsViewProps } from "./index";
import { PublishedVersions } from "./published-versions";
import { PublishingSettings } from "./publishing-settings";
import { RedirectSettingsView } from "./redirect-settings-view";
import { SettingsLoadState, SettingsShell } from "./settings-shell";
import { usageFacts } from "../../lib/usage";
import { WebsiteMembers } from "./website-members";
import { SiteActivity } from "./site-activity";
import { LiveValues } from "./live-values";
import { useSiteServices } from "../../hooks/use-site-services";
import { useSiteUsage } from "../../hooks/use-site-usage";

type FieldGroup = { title: string; keys: string[] };

/**
 * The site-settings record, split over two pages that share one draft and one
 * Save. Unknown keys are skipped; fields no group lists land in General's "Other".
 */
const RECORD_PAGES: Record<"general" | "analytics", FieldGroup[]> = {
  general: [
    { title: "General", keys: ["siteName", "locale", "faqLanguages"] },
    { title: "Brand", keys: ["favicon"] }
  ],
  analytics: [
    { title: "Analytics & consent", keys: ["analyticsProvider", "analyticsId", "analyticsPaused", "analyticsConsent"] },
    { title: "Search engines", keys: ["defaultMetaDescription", "allowIndexing", "allowStagingIndexing"] },
    { title: "AI crawlers & discovery", keys: ["blockAiSearch", "blockAiTraining", "hideLlmsTxt"] },
    { title: "Social", keys: ["defaultOgImage", "twitterHandle"] }
  ]
};

const SCHEMA_KEY = "schemaMarkup";
const HIDDEN_KEYS = new Set(["titleTemplate"]);
const ANALYTICS_KEYS = { provider: "analyticsProvider", id: "analyticsId", consent: "analyticsConsent", paused: "analyticsPaused" } as const;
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

type Props = SettingsViewProps & {
  analyticsEnabled?: boolean;
  initialRedirectId?: string;
  /** The whole site went back to an earlier version. */
  onRestored: () => void;
  /** Whether the site has a shop, and so shop settings. */
  sells: boolean;
};

export function SiteSettingsView({
  analyticsEnabled = true,
  collection,
  initialRecordId,
  initialRedirectId,
  onDirtyChange,
  onRestored,
  onSaved,
  onSelectionChange,
  redirectCollection,
  sells
}: Props) {
  const { backend: { data, name }, apiFetch, capabilities, site, workspace } = useCmsConnection();
  const siteName = site?.name;
  const administration = useSiteAdministration();
  const usage = useSiteUsage(administration?.manageSite ? administration.content.usage : undefined);
  const settingsRecord = useSettingsRecord({ collection, onDirtyChange: ignoreDirtyChange, onSaved });
  const { draft, isDirty, lastSaved, load, save, updateValue, uploadAsset, uploadGallery, uploadGalleryItem, uploadingField } = settingsRecord;
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [redirectId, setRedirectId] = useState(initialRedirectId);
  const [activeSection, setActiveSection] = useState<SettingsSection>(() => {
    if (initialRedirectId && redirectCollection) return "redirects";
    if (initialRecordId) return "general";
    return settingsSectionFromHash(window.location.hash);
  });
  const [nestedDirty, setNestedDirty] = useState(false);
  const [pendingSection, setPendingSection] = useState<SettingsSection | null>(null);
  // Each provider's ID while the provider is switched, so a GA4 ID never ends up under Plausible.
  const idByProvider = useRef<Record<string, string>>({});

  useEffect(() => {
    onSelectionChange?.(lastSaved && !isUnsaved(lastSaved) ? lastSaved.id : null);
    return () => onSelectionChange?.(null);
  }, [lastSaved, onSelectionChange]);

  // General's hook remains mounted while another section is visible. Aggregate
  // its draft with the nested editor instead of letting two hooks overwrite the
  // workspace guard's one dirty flag.
  useEffect(() => onDirtyChange(isDirty || nestedDirty), [isDirty, nestedDirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const manageSite = administration?.manageSite ?? false;
  const { services, failed, retry } = useSiteServices(manageSite && name === "rest" ? apiFetch : undefined);
  const isService = activeSection === "members" || activeSection === "activity" || activeSection === "live";
  const available: Record<SettingsSection, boolean> = {
    members: services?.members === true,
    activity: services?.activity === true,
    live: services?.live === true,
    general: true,
    publishing: true,
    analytics: true,
    redirects: Boolean(redirectCollection),
    shop: manageSite && sells,
    // The sender uses the agency's email account, so only the agency sets it.
    emails: Boolean(administration && capabilities?.delete),
    history: manageSite
  };
  // Preserve direct links while the server checks which tools this site uses.
  const section = available[activeSection] || (isService && !services) ? activeSection : "general";
  useEffect(() => showSection(section), [section]);

  // Read when a restore finishes, since someone may have started editing meanwhile.
  const settingsDirty = useRef(isDirty);
  useEffect(() => { settingsDirty.current = isDirty; }, [isDirty]);
  function handleRestored() {
    onRestored();
    // General still holds the values from before, and saving those would conflict.
    if (!settingsDirty.current) reload();
  }
  function reload() {
    setLoadState("loading");
    setAttempt((count) => count + 1);
  }

  function handleSectionChange(next: SettingsSection) {
    if (next === section) return;
    // Returning to Redirects from the sidebar should show the list.
    setRedirectId(undefined);
    // General and Analytics & SEO edit one draft, so moving between them keeps it;
    // leaving that draft (or another page's own) asks first.
    const keepsDraft = isRecordPage(section) && isRecordPage(next);
    if ((isDirty && !keepsDraft) || nestedDirty) {
      setPendingSection(next);
    } else {
      setActiveSection(next);
    }
  }

  const layoutProps = {
    activeSection: section,
    retryDiscovery: failed && !isService ? retry : undefined,
    available,
    onSectionChange: handleSectionChange,
    navigationGuard: (
      <ConfirmDialog
        {...discardPageCopy}
        onConfirm={() => {
          load(lastSaved);
          setNestedDirty(false);
          if (pendingSection) setActiveSection(pendingSection);
        }}
        onOpenChange={(open) => {
          if (!open) setPendingSection(null);
        }}
        open={pendingSection !== null}
      />
    )
  };

  // A singleton: whatever the collection holds first is the site's settings. A
  // site without any opens on the defaults, and its first save stores them.
  useEffect(() => {
    let isMounted = true;

    const read = initialRecordId
      ? data.getRecord(collection.id, initialRecordId)
      : data.listRecords(collection.id, { limit: 1 }).then(({ records }) => records[0] ?? null);
    read
      .then((record) => {
        if (!isMounted) return;
        load(record ?? unsavedRecord(collection, siteName ? { siteName } : {}));
        setLoadState("ready");
      })
      .catch(() => {
        if (isMounted) setLoadState("failed");
      });

    return () => {
      isMounted = false;
    };
    // The collection's summary refreshes after a save. Only another collection is another record.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, collection.id, data, initialRecordId, load]);

  if (section === "members" || section === "activity" || section === "live") {
    const title = SETTINGS_SECTIONS.find(item => item.id === section)!.label;
    return (
      <SiteSettingsLayout {...layoutProps}>
        <SettingsShell key={JSON.stringify([workspace?.key, site?.slug, section])} title={title}>
          {!services ? <SettingsLoadState failed={Boolean(failed)} name={title} onRetry={retry} />
            : section === "members" ? <WebsiteMembers /> : section === "live" ? <LiveValues /> : <SiteActivity />}
        </SettingsShell>
      </SiteSettingsLayout>
    );
  }

  if (section === "redirects" && redirectCollection) {
    return (
      <SiteSettingsLayout {...layoutProps}>
        <RedirectSettingsView collection={redirectCollection} initialRecordId={redirectId} onDirtyChange={setNestedDirty} onSaved={onSaved} />
      </SiteSettingsLayout>
    );
  }

  if (section === "publishing") {
    return (
      <SiteSettingsLayout {...layoutProps}>
        <PublishingSettings />
      </SiteSettingsLayout>
    );
  }

  if (section === "shop" || section === "emails") {
    return (
      <SiteSettingsLayout {...layoutProps}>
        <ConfigPage key={section} onDirtyChange={setNestedDirty} page={section} />
      </SiteSettingsLayout>
    );
  }

  if (section === "history" && administration) {
    return (
      <SiteSettingsLayout {...layoutProps}>
        <SettingsShell title="Published versions"><PublishedVersions loadMembers={administration.members} onRestored={handleRestored} /></SettingsShell>
      </SiteSettingsLayout>
    );
  }

  const pageTitle = SETTINGS_SECTIONS.find(({ id }) => id === section)?.label ?? collection.label;

  if (loadState !== "ready" || !draft) {
    return (
      <SiteSettingsLayout {...layoutProps}>
        <SettingsShell title={pageTitle}>
          <SettingsLoadState failed={loadState === "failed"} name="Site settings" onRetry={reload} />
        </SettingsShell>
      </SiteSettingsLayout>
    );
  }

  const fieldsByKey = new Map(collection.fields.map((field) => [field.key, field] as const));
  const languageErrors = new Map<string, string>();
  for (const key of ["locale", "faqLanguages"]) {
    const field = fieldsByKey.get(key);
    if (!field) continue;
    try {
      validateFieldValue(field, draft.values[key], false);
    } catch (error) {
      languageErrors.set(key, error instanceof Error ? error.message : "Check this language code.");
    }
  }
  const page = section === "analytics" ? section : "general";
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
    if (field.key === ANALYTICS_KEYS.id || field.key === ANALYTICS_KEYS.consent || field.key === ANALYTICS_KEYS.paused) {
      if (!analyticsIdCopy) return null;
      if (field.key === ANALYTICS_KEYS.id) return { ...field, label: analyticsIdCopy.label, helpText: analyticsIdCopy.helpText, required: true };
      if (field.key === ANALYTICS_KEYS.consent) return {
        ...field, label: "Open consent preferences on first visit",
        helpText: "Show the footer choices expanded until a visitor decides. Tracking always requires permission. Visitors can withdraw it in the footer."
      };
    }
    if (field.key === "allowIndexing") {
      return { ...field, label: "Show the live site in search engines", helpText: "On by default. Google and other search engines can list your pages." };
    }
    if (field.key === "allowStagingIndexing") {
      return { ...field, label: "Show the staging site in search engines", helpText: "Off by default, so a test copy never competes with your live site in search results." };
    }
    return field;
  }

  const warning = searchWarning(draft);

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
        {field.key === "allowIndexing" ? <p className="sr-only" role="status">{warning}</p> : null}
        <FieldControl
          error={languageErrors.get(field.key)}
          field={field}
          label={field.key === "allowIndexing" && warning ? <>{field.label}<SearchWarning text={warning} /></> : undefined}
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

  // The API rejects invalid JSON-LD on every save, so block it here: the
  // header names the reason, and Save / Queue / ⌘S take the editor to the field
  // (on Analytics & SEO, where it lives). A provider with no ID is blocked the same way.
  const showField = (section: "general" | "analytics", key: string, control: string) => () => {
    setActiveSection(section);
    // After the switch renders the field.
    window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(`[data-settings-field="${key}"] ${control}`);
      target?.scrollIntoView({ block: "center" });
      target?.focus({ preventScroll: true });
    }, 0);
  };
  const [languageIssue] = languageErrors;
  const saveBlock = languageIssue
    ? { title: "Check language settings", reason: languageIssue[1], show: showField("general", languageIssue[0], "input") }
    : !schemaResult.ok
    ? {
        reason: "Fix the structured data before saving: it must be valid JSON-LD.",
        show: showField("analytics", SCHEMA_KEY, '[role="textbox"]')
      }
    : analyticsId && analyticsIdCopy && !analyticsId.id
      ? {
          title: analyticsId.problem ? `Check the ${analyticsIdCopy.noun}` : `Add the ${analyticsIdCopy.noun}`,
          reason: analyticsId.problem ?? `Analytics needs the ${analyticsIdCopy.noun} to send page views. Add it, or set Provider to None.`,
          show: showField("analytics", ANALYTICS_KEYS.id, "input")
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
                <SchemaMarkupField
                  description={schemaField.helpText}
                  label={schemaField.label}
                  onChange={value => updateValue(SCHEMA_KEY, value)}
                  required={schemaField.required}
                  value={schemaText}
                />
              </div>
            </EditorSection>
          ) : null}

          {otherFields.length > 0 ? <EditorSection title="Other">{otherFields.map(renderField)}</EditorSection> : null}

          {page === "general" && manageSite ? (
            <EditorSection title="Usage">
              <FactList>
                {usageFacts(usage.value).map(({ label, value }) => (
                  <Fact key={label} label={label}>
                    {usage.loading ? <Skeleton className="h-2.5 w-15" /> : value ? <span className="tabular-nums">{value}</span> : <span className="text-cms-muted">Not available</span>}
                  </Fact>
                ))}
              </FactList>
              <p className="m-0 mt-4 text-ui text-cms-subtle">Content size counts text and settings, not images or files.</p>
            </EditorSection>
          ) : null}

          <EditorSection className="last:border-b" title="Item details">
            <FactList>
              <Fact label="Publish status">
                <StatusBadge live={Boolean(draft.liveValues)} status={draft.publishStatus} />
              </Fact>
              <Fact label="Modified">
                {isUnsaved(draft) ? "Not saved yet. These are the defaults." : <span className="tabular-nums">{formatDateTime(draft.modifiedAt)}</span>}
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
  available,
  children,
  navigationGuard,
  retryDiscovery,
  onSectionChange
}: {
  activeSection: SettingsSection;
  available: Record<SettingsSection, boolean>;
  children: ReactNode;
  navigationGuard: ReactNode;
  retryDiscovery?: () => void;
  onSectionChange: (section: SettingsSection) => void;
}) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <SitePanel.Root label="Settings sections" title="Settings">
        <SitePanel.List>
          {SETTINGS_SECTIONS.filter(({ id }) => available[id]).map(({ id, label }) => (
            <NavItem active={activeSection === id} key={id} onSelect={() => onSectionChange(id)}>{label}</NavItem>
          ))}
        </SitePanel.List>
        {retryDiscovery ? (
          <SitePanel.Group>
            <SitePanel.Message>Some settings couldn’t be loaded.</SitePanel.Message>
            <Button onClick={retryDiscovery} variant="ghost">Try again</Button>
          </SitePanel.Group>
        ) : null}
      </SitePanel.Root>
      {children}
      {navigationGuard}
    </div>
  );
}

/** Beside the switch's name: what hiding the live site from search means. A button inside a label doesn't toggle its switch. */
function SearchWarning({ text }: { text: string }) {
  return (
    <Tooltip content={text} side="top">
      <button aria-label={text} className={`ml-0.5 grid rounded-cms-sm text-cms-draft ${focusRing}`} type="button">
        <WarningIcon aria-hidden="true" size={16} weight="duotone" />
      </button>
    </Tooltip>
  );
}
