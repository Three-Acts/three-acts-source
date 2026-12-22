import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgencyClient } from "../cms/agency-client";
import type { ClientSite } from "../cms/resolve-backend";
import type { SiteConfig } from "../cms/site-config";
import { workspacePath } from "../cms/workspace-paths";
import { Button, buttonVariants, ConfirmDialog } from "../components/atoms";
import { EmptyState, linkClick, PageHeader, refusalMessage, SettingsSkeleton, siteConfigurationTitle, useActionToasts, type LeaveGuard, type Navigate } from "../components/dashboard";
import { EmailSenderSection } from "../components/dashboard/email-sender-section";
import { PaymentsSection } from "../components/dashboard/payments-section";
import { ShopPricingSection } from "../components/dashboard/shop-pricing-section";
import type { ConfigChanges } from "../components/dashboard/use-config-save";
import type { DirectoryWorkspace } from "./workspaces-dashboard";

type Loaded = { status: "loading" } | { status: "error"; message?: string } | { status: "ready"; config: SiteConfig };
type Section = "shop" | "payments" | "email";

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
  const [dirty, setDirty] = useState<Partial<Record<Section, boolean>>>({});
  const [leaving, setLeaving] = useState<() => void>();
  const version = useRef(0);
  const agencyAdmin = capabilities.delete;

  useEffect(() => {
    const controller = new AbortController();
    agency.siteConfig(key, site.slug, controller.signal).then(
      (config) => {
        if (controller.signal.aborted) return;
        version.current = config.version;
        setState({ status: "ready", config });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ status: "error", message: refusalMessage(error) });
      }
    );
    return () => controller.abort();
    // A changed role changes what the API returns.
  }, [agency, agencyAdmin, attempt, key, site.slug]);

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

  const save = useCallback(async (changes: ConfigChanges) => {
    const saved = await agency.updateSiteConfig(key, site.slug, { expectedVersion: version.current, ...changes });
    version.current = saved.version;
    // The list of affected payments belongs to the dialog that asked, not to the settings.
    setState({ status: "ready", config: { ...saved, affectedPayments: undefined } });
    return saved;
  }, [agency, key, site.slug]);
  const onDirty = useMemo(() => Object.fromEntries((["shop", "payments", "email"] as const).map((section) => [
    section, (value: boolean) => setDirty((current) => Boolean(current[section]) === value ? current : { ...current, [section]: value })
  ])) as Record<Section, (value: boolean) => void>, []);
  const reload = () => {
    setState({ status: "loading" });
    setAttempt((current) => current + 1);
  };
  const onSaved = (title: string, description?: string) => toast.push({ tone: "success", title, description, duration: 5000 });

  const back = workspacePath(workspace.slug);
  const config = state.status === "ready" ? state.config : undefined;
  const shared = { save, onReload: reload, onSaved };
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
        <EmptyState action={<Button onClick={reload}>Try again</Button>} description={state.message ?? "Check your connection and try again. Nothing you’ve saved is affected."} icon="warning-circle" title="These settings couldn’t load" />
      ) : !config ? (
        <SettingsSkeleton sections={[
          { title: "Shop pricing", fields: ["w-140", "w-140", "w-140"] },
          ...(agencyAdmin ? [{ title: "Payments", fields: ["w-140", "w-140"] }, { title: "Email sender", fields: ["w-140", "w-140"] }] : [])
        ]} />
      ) : (
        <div className="flex flex-col">
          <ShopPricingSection config={config} onDirty={onDirty.shop} {...shared} />
          {config.providers ? <PaymentsSection config={config} onDirty={onDirty.payments} {...shared} /> : null}
          {config.source.email ? <EmailSenderSection config={config} onDirty={onDirty.email} {...shared} /> : null}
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
