import { useEffect, useMemo, useState } from "react";
import type { AgencyClient } from "../cms/agency-client";
import type { ClientSite } from "../cms/resolve-backend";
import type { SiteConfig } from "../cms/site-config";
import { workspacePath } from "../cms/workspace-paths";
import { Button, buttonVariants, ConfirmDialog } from "../components/atoms";
import { EmptyState, linkClick, PageHeader, refusalMessage, SettingsSkeleton, siteConfigurationTitle, useActionToasts, type LeaveGuard, type Navigate } from "../components/dashboard";
import { CONFIG_SECTIONS, configVersions, type ConfigSection } from "../components/dashboard/config-versions";
import { EmailSenderSection } from "../components/dashboard/email-sender-section";
import { PaymentsSection } from "../components/dashboard/payments-section";
import { ShopPricingSection } from "../components/dashboard/shop-pricing-section";
import type { ConfigChanges } from "../components/dashboard/use-config-save";
import type { DirectoryWorkspace } from "./workspaces-dashboard";

type Loaded = { status: "loading" } | { status: "error"; message?: string } | { status: "ready"; config: SiteConfig };

/** A site's shop pricing and, for agency admins, its payments and email sender. Each section saves by itself. */
export default function SiteConfigurationTab({ agency, navigate, onLeaveGuard, site, workspace }: {
  agency: AgencyClient;
  navigate: Navigate;
  onLeaveGuard: (guard: LeaveGuard | null) => void;
  site: ClientSite;
  workspace: DirectoryWorkspace;
}) {
  const { key, capabilities } = workspace;
  const { toast } = useActionToasts(JSON.stringify([key, site.slug, capabilities]));
  const [state, setState] = useState<Loaded>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [dirty, setDirty] = useState<Partial<Record<ConfigSection, boolean>>>({});
  const [leaving, setLeaving] = useState<() => void>();
  const [versions] = useState(configVersions);
  const [restarts, setRestarts] = useState<Record<ConfigSection, number>>({ shop: 0, payments: 0, email: 0 });
  const agencyAdmin = capabilities.delete;

  useEffect(() => {
    const controller = new AbortController();
    agency.siteConfig(key, site.slug, controller.signal).then(
      (config) => {
        if (controller.signal.aborted) return;
        versions.received(config);
        setState({ status: "ready", config });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ status: "error", message: refusalMessage(error) });
      }
    );
    return () => controller.abort();
    // A changed role changes what the API returns.
  }, [agency, agencyAdmin, attempt, key, site.slug, versions]);

  const unsaved = Object.values(dirty).some(Boolean);
  useEffect(() => {
    if (!unsaved) return;
    onLeaveGuard((proceed) => {
      setLeaving(() => proceed);
      return true;
    });
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      onLeaveGuard(null);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [onLeaveGuard, unsaved]);

  async function save(section: ConfigSection, changes: ConfigChanges) {
    const saved = await agency.updateSiteConfig(key, site.slug, { expectedVersion: versions.expected(section), ...changes });
    versions.received(saved, section);
    // The list of affected payments belongs to the dialog that asked, not to the settings.
    setState({ status: "ready", config: { ...saved, affectedPayments: undefined } });
    return saved;
  }
  /**
   * Loads the latest without leaving the page, so unsaved edits in the other sections stay.
   * Sections without any start again, or an old draft would read as an edit to the new settings.
   */
  async function reload(reloading: ConfigSection) {
    const config = await agency.siteConfig(key, site.slug);
    const unedited = versions.unedited(reloading);
    versions.received(config);
    setRestarts((current) => ({ ...current, ...Object.fromEntries(unedited.map((section) => [section, current[section] + 1])) }));
    setState({ status: "ready", config });
  }
  const onDirty = useMemo(() => Object.fromEntries(CONFIG_SECTIONS.map((section) => [section, (value: boolean) => {
    versions.editing(section, value);
    setDirty((current) => Boolean(current[section]) === value ? current : { ...current, [section]: value });
  }])) as Record<ConfigSection, (value: boolean) => void>, [versions]);
  const retry = () => {
    setState({ status: "loading" });
    setAttempt((current) => current + 1);
  };
  const onSaved = (title: string, description?: string) => toast.push({ tone: "success", title, description, duration: 5000 });

  const back = workspacePath(workspace.slug);
  const config = state.status === "ready" ? state.config : undefined;
  const props = (section: ConfigSection) => ({
    onDirty: onDirty[section], onReload: () => reload(section), onSaved, save: (changes: ConfigChanges) => save(section, changes)
  });
  return (
    <>
      <PageHeader
        actions={<a className={buttonVariants()} href={back} onClick={linkClick(back, navigate)}>Back to sites</a>}
        description={`${site.name} · ${workspace.name}`}
        kind="tab"
        mark={{ name: workspace.name, src: workspace.logoUrl }}
        status={unsaved ? "Unsaved changes" : ""}
        title={siteConfigurationTitle(agencyAdmin)}
      />
      {state.status === "error" ? (
        <EmptyState action={<Button onClick={retry}>Try again</Button>} description={state.message ?? "Check your connection and try again. Nothing you’ve saved is affected."} icon="warning-circle" title="These settings couldn’t load" />
      ) : !config ? (
        <SettingsSkeleton sections={[
          { title: "Shop pricing", fields: ["w-140", "w-140", "w-140"] },
          ...(agencyAdmin ? [{ title: "Payments", fields: ["w-140", "w-140"] }, { title: "Email sender", fields: ["w-140", "w-140"] }] : [])
        ]} />
      ) : (
        <div className="flex flex-col">
          <ShopPricingSection config={config} key={`shop-${restarts.shop}`} {...props("shop")} />
          {config.providers ? <PaymentsSection config={config} key={`payments-${restarts.payments}`} {...props("payments")} /> : null}
          {config.source.email ? <EmailSenderSection config={config} key={`email-${restarts.email}`} {...props("email")} /> : null}
        </div>
      )}
      <ConfirmDialog
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        description="The changes you haven’t saved on this page will be lost."
        onConfirm={() => {
          const proceed = leaving;
          setLeaving(undefined);
          onLeaveGuard(null);
          proceed?.();
        }}
        onOpenChange={(open) => !open && setLeaving(undefined)}
        open={Boolean(leaving)}
        title="Discard unsaved changes?"
      />
    </>
  );
}
