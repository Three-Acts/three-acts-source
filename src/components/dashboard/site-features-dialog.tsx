import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ApiRequestError, parseSiteFeatures, SITE_FEATURES, type SiteFeature } from "@three-acts/sdk";
import { loadSiteCapabilities, type AgencyClient, type SiteFeatureSettings } from "../../cms/agency-client";
import { Button, Checkbox, Modal } from "../atoms";
import { DialogFooter, DialogForm } from "./dialog-form";

const featureLabels = {
  auth: "Shopper accounts",
  commerce: "Storefront and checkout",
  forms: "Website forms",
  analytics: "Website analytics",
  "order-history": "Shopper order history"
};

function sameSelection(left: readonly SiteFeature[] | null, right: readonly SiteFeature[] | null): boolean {
  if (left === null || right === null) return left === right;
  return left.length === right.length && left.every((feature) => right.includes(feature));
}

type Props = {
  agency: AgencyClient;
  onClose: () => void;
  onSaved: () => void;
  open: boolean;
  site: { slug: string; name: string };
  workspaceKey: string;
};

export function SiteFeaturesDialog({ agency, onClose, onSaved, open, site, workspaceKey }: Props) {
  const formId = useId();
  const [settings, setSettings] = useState<SiteFeatureSettings | null>();
  const [attempt, setAttempt] = useState(0);
  const [offered, setOffered] = useState<readonly SiteFeature[]>(SITE_FEATURES);
  const [selection, setSelection] = useState<readonly SiteFeature[] | null>(null);
  const [saveError, setSaveError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    active.current = controller;
    // Without an answer, ask to try again: offering everything could offer what won't save.
    void loadSiteCapabilities(agency, workspaceKey, site.slug, controller.signal).then(
      ({ available, ...next }) => {
        if (controller.signal.aborted) return;
        const usable = (features: readonly SiteFeature[]) => features.filter((feature) => available.includes(feature));
        setOffered(available);
        setSettings({ ...next, features: usable(next.features) });
        setSelection(next.override && usable(next.override));
      },
      () => {
        if (!controller.signal.aborted) setSettings(null);
      }
    );
    return () => {
      controller.abort();
      if (active.current === controller) active.current = null;
    };
  }, [agency, attempt, open, site.slug, workspaceKey]);

  const canSave = Boolean(settings && !sameSelection(selection, settings.override));
  const enabled = selection ?? settings?.features ?? [];
  const authEnabled = enabled.includes("auth");
  const missing = SITE_FEATURES.filter((feature) => !offered.includes(feature)).map((feature) => featureLabels[feature]);
  // The first time, the API installs the shop's database.
  const installs = selection?.some((feature) => (feature === "auth" || feature === "commerce") && !settings?.features.includes(feature));
  const automaticHistory = authEnabled && enabled.includes("commerce");

  function changeFeature(feature: SiteFeature, checked: boolean) {
    if (selection === null) return;
    const next = checked ? [...selection, feature] : selection.filter((item) => item !== feature);
    // Removing accounts also removes their order history. The shared parser
    // applies the same implied capabilities and validation as the API.
    const requested = feature === "auth" && !checked ? next.filter((item) => item !== "order-history") : next;
    setSelection(parseSiteFeatures(requested));
    setSaveError(undefined);
  }

  function close() {
    if (!savingRef.current) onClose();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const controller = active.current;
    if (!canSave || savingRef.current || !controller) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(undefined);
    try {
      await agency.updateSiteFeatures(workspaceKey, site.slug, selection);
      if (controller.signal.aborted) return;
      onSaved();
      onClose();
    } catch (error) {
      if (!controller.signal.aborted) {
        setSaveError(error instanceof ApiRequestError ? error.message : "The capabilities couldn’t be saved. Try again.");
      }
    } finally {
      savingRef.current = false;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  return (
    <Modal
      className="w-110"
      footer={<DialogFooter busy={saving} busyLabel="Saving…" canSubmit={canSave} formId={formId} onCancel={close} submitLabel="Save capabilities" />}
      onClose={close}
      open={open}
      title={`Capabilities for ${site.name}`}
    >
      {settings === undefined ? <p className="m-0" role="status">Loading capabilities…</p> : settings === null ? (
        <div className="flex flex-col items-start gap-2">
          <p className="m-0" role="alert">Could not load the site’s capabilities. Check the API connection and try again.</p>
          <Button onClick={() => { setSettings(undefined); setAttempt((current) => current + 1); }}>Try again</Button>
        </div>
      ) : (
        <DialogForm busy={saving} busyLabel="Saving capabilities…" formId={formId} onSubmit={(event) => void save(event)}>
          <label className="flex items-center gap-2">
            <Checkbox
              ariaLabel="Use platform defaults"
              checked={selection === null}
              disabled={saving}
              onChange={(inherit) => { setSelection(inherit ? null : settings.features); setSaveError(undefined); }}
              tabIndex={saving ? -1 : 0}
            />
            Use platform defaults
          </label>
          {selection !== null || settings.override === null ? <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-2 p-0 font-medium">Optional site capabilities</legend>
            {SITE_FEATURES.filter((feature) => offered.includes(feature)).map((feature) => {
              const disabled = saving || selection === null || (feature === "order-history" && (!authEnabled || automaticHistory));
              return (
                <label className="flex items-center gap-2" key={feature}>
                  <Checkbox
                    ariaLabel={featureLabels[feature]}
                    checked={enabled.includes(feature)}
                    disabled={disabled}
                    onChange={(checked) => changeFeature(feature, checked)}
                    tabIndex={disabled ? -1 : 0}
                  />
                  {featureLabels[feature]}
                </label>
              );
            })}
            {missing.length ? <p className="m-0 text-cms-muted">Not available on this site: {missing.join(", ").toLowerCase()}.</p> : null}
            {offered.includes("order-history") && selection !== null && (automaticHistory || !authEnabled) ? (
              <p className="m-0 text-cms-muted">
                {automaticHistory ? "Order history is included when accounts and checkout are both enabled." : "Order history requires shopper accounts."}
              </p>
            ) : null}
          </fieldset> : null}
          <p className="m-0 text-cms-muted">
            {selection === null && settings.override !== null
              ? "Saving uses the platform defaults for this site."
              : "Publish and rebuild the website after changing its capabilities."}
          </p>
          {installs ? <p className="m-0 text-cms-muted">Turning on accounts or checkout for the first time can take a few seconds.</p> : null}
          {saveError && <p className="m-0 text-cms-danger" role="alert">{saveError}</p>}
        </DialogForm>
      )}
    </Modal>
  );
}
