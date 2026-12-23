import { useEffect, useId, useState } from "react";
import type { SiteFeature } from "@three-acts/sdk";
import { loadSiteCapabilities, type AgencyClient, type SiteFeatureSettings } from "../../cms/agency-client";
import { Button, Modal, Skeleton } from "../atoms";
import { CapabilityOptions } from "./capability-options";
import { chosenFeatures, sameChoice, savedChoice, type CapabilityChoice } from "./capability-rules";
import { DialogFooter, DialogForm } from "./dialog-form";
import { useDialogForm } from "./use-dialog-form";

type Props = {
  agency: AgencyClient;
  /** Agency admins also see what a site can't have. */
  agencyAdmin: boolean;
  onClose: () => void;
  /** The save failed: a toast, and the choice stays. */
  onFailure: (error: unknown, retry: () => void) => void;
  onSaved: () => void;
  open: boolean;
  site: { slug: string; name: string };
  workspaceKey: string;
};

type Loaded = { settings: SiteFeatureSettings; choice: CapabilityChoice };

export function SiteFeaturesDialog({ agency, agencyAdmin, onClose, onFailure, onSaved, open, site, workspaceKey }: Props) {
  const formId = useId();
  const [state, setState] = useState<Loaded | "loading" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const loaded = typeof state === "string" ? undefined : state;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    // Without an answer, ask to try again: offering everything could offer what won't save.
    loadSiteCapabilities(agency, workspaceKey, site.slug, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        const usable = (features: SiteFeature[]) => features.filter((feature) => result.available.includes(feature));
        const settings = { ...result, features: usable(result.features), override: result.override && usable(result.override) };
        setState({ settings, choice: savedChoice(settings) });
      },
      () => {
        if (!controller.signal.aborted) setState("failed");
      }
    );
    return () => controller.abort();
  }, [agency, attempt, open, site.slug, workspaceKey]);

  const form = useDialogForm({
    fields: [] as const,
    submit: async () => {
      if (loaded) await agency.updateSiteFeatures(workspaceKey, site.slug, chosenFeatures(loaded.choice));
    },
    onDone: () => {
      onSaved();
      onClose();
    },
    onFailure
  });
  const canSave = Boolean(loaded && !sameChoice(loaded.choice, savedChoice(loaded.settings)));

  return (
    <Modal
      bodyClassName="p-0"
      className="w-110"
      footer={<DialogFooter busy={form.busy} busyLabel="Saving…" canSubmit={canSave} formId={formId} onCancel={onClose} submitLabel="Save capabilities" />}
      onClose={onClose}
      open={open}
      title={`Capabilities for ${site.name}`}
    >
      {state === "failed" ? (
        <div className="flex flex-col items-start gap-2 p-4">
          <p className="m-0" role="alert">The site’s capabilities couldn’t load. Check your connection and try again.</p>
          <Button onClick={() => { setState("loading"); setAttempt((current) => current + 1); }}>Try again</Button>
        </div>
      ) : !loaded ? (
        <div className="flex flex-col gap-3 p-4" role="status">
          <span className="sr-only">Loading capabilities…</span>
          {Array.from({ length: 6 }, (_, index) => <Skeleton className="h-3 w-40" key={index} />)}
        </div>
      ) : (
        <DialogForm busy={form.busy} busyLabel="Saving capabilities…" className="flex flex-col" formId={formId} onSubmit={(event) => {
          event.preventDefault();
          if (canSave) void form.run();
        }}>
          <CapabilityOptions
            agencyAdmin={agencyAdmin}
            busy={form.busy}
            choice={loaded.choice}
            context={loaded.settings}
            note="Publish the website again for changes to show."
            onChange={(choice) => setState({ ...loaded, choice })}
          />
        </DialogForm>
      )}
    </Modal>
  );
}
