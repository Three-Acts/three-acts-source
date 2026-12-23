import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowSquareOutIcon, ArrowsClockwiseIcon, CheckCircleIcon, ClockIcon, CopyIcon, GitBranchIcon,
  GlobeIcon, PlusIcon, SpinnerGapIcon, TrashIcon, WarningIcon, XIcon
} from "@phosphor-icons/react";
import { normalizeDomainName } from "@three-acts/authoring/cms";
import { useCmsConnection } from "../../cms/backend-context";
import { describeServiceError } from "../../cms/errors";
import type { CmsPublishingAdapter, PublishingEnvironment, PublishTarget, SiteDomain, SitePublishing } from "../../cms/types";
import { useSitePublishing } from "../../hooks/use-site-publishing";
import { cn } from "../../lib/class-names";
import { BuildCheck, ProductionReadiness } from "./publishing-readiness";
import { domainNote, lastPublishText, launchCopyNotice, primaryImpact, removalImpact } from "../../lib/publishing-copy";
import { destinationUrl } from "../workspace/publish-review-data";
import { Button, ConfirmDialog, eyebrowClass, IconButton, Input, ScrollArea, Select, Tooltip, useToast } from "../atoms";
import { SettingsHeader } from "../editor/settings-header";

const labels = { staging: "Staging", production: "Production" };
type Change = { kind: "branch" | "primary" | "remove" | "retire"; value: string; version: string };
type Update = (target: PublishTarget, save: () => Promise<SitePublishing>, title: string) => Promise<boolean>;

export function PublishingSettings() {
  const { info, infoState, rebuild, refresh, running, setInfo } = useSitePublishing();
  const { backend: { publishing, name }, onSiteAddress } = useCmsConnection();
  const toast = useToast();
  const [busy, setBusy] = useState<PublishTarget | "refresh" | null>(null);
  const [reload, setReload] = useState(0);
  const disabled = Boolean(busy || running);
  const mock = name === "mock";
  // The last refusal stays on screen until a later change goes through.
  const refusal = useRef<string | null>(null);

  // A site can stay open while its projects are changed in Vercel.
  useEffect(() => {
    void refresh();
    const sync = () => {
      void refresh();
      setReload((current) => current + 1);
    };
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, [refresh]);

  async function sync() {
    setBusy("refresh");
    if (await refresh()) setReload((current) => current + 1);
    else toast.push({ tone: "error", title: "Couldn’t refresh publishing", description: "Showing the last known settings." });
    setBusy(null);
  }

  const update: Update = async (target, save, title) => {
    if (disabled) return false;
    setBusy(target);
    try {
      const next = await save();
      // Branch and staging mutations refresh hosting but omit production-only operator settings.
      setInfo({
        ...next,
        localSchedule: info?.localSchedule,
        domainSettings: next.domainSettings ?? info?.domainSettings
      });
      const settings = next.domainSettings;
      if (target === "production" && settings?.directory === "agency" && !settings.syncFailed) {
        onSiteAddress?.(settings.siteUrl);
      }
      const environment = next.environments?.[target];
      if (environment?.issue && !environment.version) throw new Error(environment.issue);
      if (target === "production" && settings?.syncFailed) {
        toast.push({ tone: "warning", title: "Hosting updated", description: "The workspace address couldn’t be updated. Check Publishing to try again." });
      } else {
        toast.push({ tone: "success", title, duration: 4000 });
      }
      if (refusal.current) toast.dismiss(refusal.current);
      refusal.current = null;
      return true;
    } catch (error) {
      refusal.current = toast.push({ tone: "error", emphasis: "tinted", title: "Couldn’t confirm the change", description: describeServiceError(error) });
      // A provider may have completed part of a redirect change. Re-read without replaying it.
      await refresh();
      return false;
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <SettingsHeader
      action={<>
        <Tooltip content={mock ? "Refresh demo data" : "Refresh from Vercel and GitHub"}>
          <IconButton aria-label="Refresh publishing settings" disabled={!publishing || disabled} onClick={() => void sync()}>
            <ArrowsClockwiseIcon aria-hidden="true" className={cn(busy === "refresh" && "animate-spin")} size={14} />
          </IconButton>
        </Tooltip>
        <Button disabled={disabled || !Object.values(info?.destinations ?? {}).some((url) => destinationUrl(url ?? undefined))} onClick={() => rebuild()}>
          {running === "rebuild" && <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={13} />}
          Rebuild site
        </Button>
      </>}
      meta={mock && <span className="text-ui text-cms-subtle">Demo · Changes stay in this tab</span>}
      title="Publishing"
    />
  );

  return (
    <Frame header={header}>
      {!publishing || infoState !== "ready" || !info ? (
        <div className="grid flex-1 place-content-center justify-items-center gap-3 p-8 text-center text-ui text-cms-muted" role="status">
          {infoState === "error" ? <>
            Publishing couldn’t be loaded.
            <Button disabled={disabled} onClick={() => void sync()}>Try again</Button>
          </> : publishing ? "Loading publishing…" : "Publishing isn’t available for this site."}
        </div>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          {(["staging", "production"] as const).map((target) => (
            <EnvironmentSection
              busy={busy === target} disabled={disabled} info={info} key={target}
              mock={mock} publishing={publishing} reload={reload} target={target} update={update}
            />
          ))}
          {info.managesDomains === false && <p className="m-4 text-ui text-cms-muted">Contact a site administrator to manage publishing settings.</p>}
        </ScrollArea>
      )}
    </Frame>
  );
}

type EnvironmentProps = {
  busy: boolean;
  disabled: boolean;
  info: SitePublishing;
  mock: boolean;
  publishing: CmsPublishingAdapter;
  reload: number;
  target: PublishTarget;
  update: Update;
};

function EnvironmentSection({ busy, disabled, info, mock, publishing, reload, target, update }: EnvironmentProps) {
  const { activeTarget } = useSitePublishing();
  const [adding, setAdding] = useState(false);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [change, setChange] = useState<Change | null>(null);
  const addressRef = useRef<HTMLAnchorElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const domainList = useRef<HTMLUListElement>(null);
  const label = labels[target];
  const project = info.environments?.[target];
  const production = target === "production";
  const legacy = !info.environments && production && info.connected;
  const scope = legacy ? undefined : target;
  const domains = project?.domains ?? (legacy ? info.domains : []);
  const custom = domains.filter((domain) => !domain.name.endsWith(".vercel.app"));
  const primary = domains.find((domain) => domain.primary && domain.status === "valid" && !domain.redirectTo);
  const url = destinationUrl(info.destinations?.[target] ?? undefined);
  const connected = Boolean(project?.version || legacy);
  const managedStaging = Boolean(project?.managed && !production);
  const primaryOptions = domains.filter(({ name, status }) =>
    status === "valid" && !(project?.managed && name.endsWith(".vercel.app")));
  const editable = connected && !managedStaging && info.managesDomains !== false;
  const canChoosePrimary = editable && primaryOptions.some(entry => !entry.primary);
  const primaryName = primary?.name ?? (url ? new URL(url).host : "No verified domain");
  const building = activeTarget === target || (production && info.status === "building");
  const version = project?.version ?? "";
  const confirm = (kind: Change["kind"], value: string) => setChange({ kind, value, version });
  const promoting = change?.kind === "primary" && custom.find(domain => domain.name === change.value);
  const affected = domains.filter((domain) => domain.redirectTo === change?.value).map((domain) => domain.name);

  async function add(event: FormEvent) {
    event.preventDefault();
    let name: string;
    try {
      name = normalizeDomainName(input);
    } catch (error) {
      setError(input.toLowerCase().includes(".vercel.app") ? "Vercel provides that address. Enter a domain you own." : describeServiceError(error));
      return;
    }
    if (await update(target, () => publishing.addDomain(name, scope), `Added ${name} to ${label}`)) {
      setInput("");
      setAdding(false);
    }
  }

  function focusAfterUpdate(index?: number) {
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const row = index === undefined ? undefined : domainList.current?.children.item(index) ?? domainList.current?.lastElementChild;
      (row?.querySelector("button") ?? sectionRef.current?.querySelector("button") ?? addressRef.current)?.focus();
    });
  }

  function apply() {
    if (!change || !editable || disabled || change.version !== version) return;
    const { kind, value } = change;
    if (kind === "branch") {
      void update(target, () => publishing.setBranch(target, value, change.version), `${label} now builds from ${value}`);
    } else if (kind === "primary") {
      void update(target, async () => {
        const next = await publishing.domainAction(value, "primary", scope);
        const choices = next.environments?.[target]?.domains ?? next.domains;
        if (!choices.some(domain => domain.name === value && domain.primary)) throw new Error("Check the primary domain at your host.");
        return next;
      }, `${label} now uses ${value}`);
    } else if (kind === "retire") {
      if (!publishing.reconcileAddress || !production) return;
      const reconcile = publishing.reconcileAddress;
      void update(target, async () => {
        const next = await reconcile(value);
        if (!next.domainSettings || next.domainSettings.siteUrl === "https://" + value) throw new Error("Try again after checking workspace access.");
        return next;
      }, "Retired address removed").then(() => focusAfterUpdate());
    } else {
      const index = custom.findIndex(domain => domain.name === value);
      void update(target, () => publishing.removeDomain(value, scope), `Removed ${value} from ${label}`)
        .then(() => focusAfterUpdate(index));
    }
  }

  function instructions() {
    if (production && project?.managed && connected && !url && !primary) {
      return "The main Vercel project is connected. Verify a custom domain to enable Production publishing.";
    }
    if (project?.issue) return project.issue;
    if (production) {
      if (url) return "Publish queued changes to the public site.";
      if (!connected) return "Connect the website and verify a custom domain to enable Production publishing.";
      return "Verify a custom domain and check the publishing setup to enable Production.";
    }
    if (url) return "Publish to Staging to share changes for review. They stay in the queue until you publish to Production.";
    return "Staging needs a separate Vercel project. The website address on the dashboard opens the main site.";
  }

  return (
    <section ref={sectionRef} aria-label={label} className="@container border-b border-cms-line p-4 text-ui">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-h-control-sm items-center gap-3">
          <h2 className={cn(eyebrowClass, "m-0")}>{label}</h2>
          {building || busy ? (
            <span className="inline-flex items-center gap-1.5 text-cms-pending" role="status">
              <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={13} />{busy ? "Updating…" : "Building…"}
            </span>
          ) : url ? (
            <span className="inline-flex items-center gap-1.5 text-cms-success">
              <CheckCircleIcon aria-hidden="true" size={13} />{production && info.status === "live" && !info.rebuildCanonical ? "Live" : "Connected"}
            </span>
          ) : <span className="text-cms-subtle">{connected ? "Setup needed" : "Not connected"}</span>}
        </div>
        {editable && !adding && (
          <Button aria-label={`Add domain to ${label}`} disabled={disabled} onClick={() => setAdding(true)}>
            <PlusIcon aria-hidden="true" size={13} />Add domain
          </Button>
        )}
      </div>
      <p className="m-0 mt-1 text-cms-muted">{instructions()}</p>
      {production && info.homepageSource === "launch" && <p className="m-0 mt-2 text-cms-text">{launchCopyNotice}</p>}
      {(connected || url) && (
        <div className="mt-4 grid grid-cols-1 gap-3 @lg:grid-cols-2">
          <div className="grid min-w-0 content-start gap-1.5">
            <div className="flex items-center justify-between gap-2 text-cms-muted">
              <span className="shrink-0">GitHub branch</span>
              <span className="truncate text-cms-subtle" title={project?.repository ?? undefined}>{project?.repository}</span>
            </div>
            {project?.branch && editable && !project.managed ? (
              <BranchPicker
                disabled={disabled} key={`${project.repository}-${reload}`} onSelect={(branch) => confirm("branch", branch)}
                project={project} publishing={publishing} target={target}
              />
            ) : <span className="flex h-control items-center gap-2 truncate text-cms-muted"><GitBranchIcon size={14} />{project?.branch ?? (project ? "No GitHub connection" : "Unavailable")}</span>}
          </div>
          <div className="grid min-w-0 content-start gap-1.5">
            <span className="text-cms-muted">Primary domain</span>
            <div className="flex min-w-0 items-center gap-2">
              {canChoosePrimary ? (
                <Select
                  ariaLabel={`${label} primary domain`} className="min-w-0 flex-1" compactPopup
                  disabled={disabled}
                  onValueChange={(name) => { if (name && name !== primary?.name) confirm("primary", name); }}
                  options={[
                    ...(!primary ? [{ label: primaryName, value: "", placeholder: true }] : []),
                    ...primaryOptions.map(({ name }) => ({
                      value: name, label: name, icon: <GlobeIcon aria-hidden="true" size={14} />,
                      group: name.endsWith(".vercel.app") ? "Provided by Vercel" : "Custom domains"
                    }))
                  ]}
                  value={primary?.name ?? ""}
                />
              ) : (
                <span className="flex h-control min-w-0 flex-1 items-center gap-2 text-cms-text">
                  <GlobeIcon aria-hidden="true" className="shrink-0" size={14} />
                  <span className="truncate" title={primaryName}>{primaryName}</span>
                </span>
              )}
              {url && (
                <Tooltip content={url}>
                  <a ref={addressRef} aria-label={`Open ${label} site`} className="inline-grid size-8 shrink-0 place-items-center rounded-cms text-cms-muted hover:bg-cms-raised hover:text-cms-text" href={url} rel="noreferrer" target="_blank">
                    <ArrowSquareOutIcon aria-hidden="true" size={15} />
                  </a>
                </Tooltip>
              )}
            </div>
          </div>
        </div>
      )}
      {production && (
        <ProductionReadiness
          addressRef={addressRef} disabled={disabled || !editable} info={info}
          onRetire={editable && publishing.reconcileAddress ? name => confirm("retire", name) : undefined}
          onSync={domain => void update(target, () => publishing.domainAction(domain.name, "verify", scope), "Address checked")}
        />
      )}
      <BuildCheck target={target} addressRef={addressRef} />
      {adding && editable && (
        <form className="mt-3 grid gap-1.5" onSubmit={(event) => void add(event)}>
          <div className="flex items-center gap-2">
            <Input
              aria-label={`New ${label} domain`} autoCapitalize="none" autoComplete="off" autoFocus className="min-w-0 flex-1"
              disabled={disabled} onChange={(event) => { setInput(event.target.value); setError(""); }}
              placeholder={production ? "example.com" : "staging.example.com"} spellCheck={false} value={input}
            />
            <Button disabled={disabled || !input.trim()} type="submit" variant="primary">Add domain</Button>
            <IconButton aria-label="Cancel adding domain" disabled={disabled} onClick={() => { setAdding(false); setInput(""); setError(""); }}><XIcon size={13} /></IconButton>
          </div>
          {error && <span className="text-cms-danger" role="alert">{error}</span>}
        </form>
      )}
      {custom.length > 0 && (
        <ul ref={domainList} aria-label={`${label} custom domains`} className="m-0 mt-3 list-none divide-y divide-cms-line rounded-cms-lg border border-cms-line-strong p-0">
          {custom.map((domain) => (
            <li className="grid min-w-0 gap-2 px-3 py-2" key={domain.name}>
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="m-0 truncate text-cms-text" title={domain.name}>{domain.name}</p>
                  {domain.status === "valid" && <p className="m-0 mt-0.5 truncate text-cms-muted">{domainNote(domain)}</p>}
                </div>
                {domain.status === "valid" ? (
                  <a className="inline-flex items-center gap-1.5 text-cms-success hover:underline" href={`https://${domain.name}`} rel="noopener noreferrer" target="_blank" aria-label={`Verified: open ${domain.name} in a new tab`}>
                    <CheckCircleIcon aria-hidden="true" size={13} />Verified<ArrowSquareOutIcon aria-hidden="true" size={13} />
                  </a>
                ) : <>
                  <span className="inline-flex items-center gap-1.5 text-cms-pending"><ClockIcon aria-hidden="true" size={13} />{domain.status === "pending" ? "Waiting for DNS" : "Check DNS"}</span>
                  {editable && <Button disabled={disabled} onClick={() => void update(target, () => publishing.domainAction(domain.name, "verify", scope), "DNS status refreshed")}>Check DNS</Button>}
                </>}
                {editable && <Tooltip content="Remove domain">
                  <IconButton aria-label={`Remove ${domain.name}`} className="bg-transparent shadow-none hover:text-cms-danger" disabled={disabled} onClick={() => confirm("remove", domain.name)}>
                    <TrashIcon aria-hidden="true" size={13} />
                  </IconButton>
                </Tooltip>}
              </div>
              {domain.status !== "valid" && editable && <>
                <p className="m-0 text-cms-muted">{mock ? "Example records only. Check DNS after five seconds to simulate verification." :
                  domain.records.length ? "Add these records at your DNS provider, then check DNS again." : "Vercel hasn’t supplied DNS instructions yet. Check again in a few minutes."}</p>
                {domain.records.length > 0 && <DnsRecords domain={domain} />}
              </>}
            </li>
          ))}
        </ul>
      )}
      {production && (info.lastPublish || url || info.homepageSource === "launch") && (
        <p className="m-0 mt-3 text-cms-muted">
          Last published · {info.homepageSource === "launch" ? "No CMS publication yet" : info.lastPublish ? lastPublishText(info.lastPublish) : "Unconfirmed"}
        </p>
      )}
      {production && info.status === "failed" && <p className="m-0 mt-2 flex items-center gap-1.5 text-cms-draft"><WarningIcon size={13} />The last build failed.</p>}
      <ConfirmDialog
        confirmLabel={change?.kind === "retire" ? "Clear address" : change?.kind === "remove" ? "Remove" : change?.kind === "branch" ? "Change branch" : "Change domain"}
        confirmVariant={change?.kind === "remove" || change?.kind === "retire" ? "danger" : "primary"}
        description={!change ? "" : change.kind === "retire"
          ? `Only continue if ${change.value} is retired. The workspace link and default checkout return address will ${project?.managed ? "return to the Vercel address" : "be removed"}. Explicit payment settings and hosting will stay unchanged.`
          : change.kind === "remove"
          ? `Visitors will no longer reach ${label} at ${change.value}.${affected.length ? " This also changes redirects from " + affected.join(", ") + "." : ""}${production ? " " + removalImpact(info.domainSettings, change.value) : ""}`
          : change.kind === "branch"
            ? `Future ${label} builds will use ${change.value} from ${project?.repository}. ${mock ? "This is a simulated change." : "This changes the tracked branch in Vercel. Pushes to it can trigger deployments."}`
            : production && promoting
              ? primaryImpact(info, promoting)
              : `${label} will use ${change.value}.${primary ? " " + primary.name + " and its redirects will point to the new address." : ""}`}
        onConfirm={apply} onOpenChange={(open) => { if (!open) setChange(null); }}
        open={Boolean(change && change.version === version && editable && !disabled)}
        title={change?.kind === "retire" ? "Clear the workspace address?" : change?.kind === "remove" ? `Remove ${change.value}?` : `Change the ${label} ${change?.kind === "branch" ? "branch" : "domain"}?`}
      />
    </section>
  );
}

function BranchPicker({ disabled, onSelect, project, publishing, target }: {
  disabled: boolean;
  onSelect: (name: string) => void;
  project: PublishingEnvironment;
  publishing: CmsPublishingAdapter;
  target: PublishTarget;
}) {
  const [branches, setBranches] = useState<string[]>([]);
  const [error, setError] = useState("");
  const current = project.branch ?? "";
  useEffect(() => {
    let live = true;
    publishing.branches(target).then(
      (names) => { if (live) setBranches(names); },
      (error) => { if (live) setError(describeServiceError(error)); }
    );
    return () => { live = false; };
  }, [publishing, target]);
  return <>
    <Select
      ariaLabel={`${labels[target]} GitHub branch`} compactPopup disabled={disabled || branches.length === 0}
      onValueChange={(branch) => { if (branch !== current) onSelect(branch); }}
      options={[...new Set([current, ...branches])].map((name) => ({
        label: name, value: name, icon: <GitBranchIcon aria-hidden="true" size={14} />
      }))}
      value={current}
    />
    {error && <span className="text-cms-draft" role="status">{error}</span>}
  </>;
}

/** The records to add at the domain provider, each with a copy button for its value. */
function DnsRecords({ domain }: { domain: SiteDomain }) {
  const toast = useToast();
  const columns = "grid grid-cols-[4rem_minmax(4rem,1fr)_minmax(0,2fr)_auto] items-center gap-3";
  return (
    <section aria-label={`DNS records for ${domain.name}`} className="rounded-cms-lg border border-cms-line-strong bg-cms-surface px-3 py-2 text-ui">
      <div className={cn(columns, eyebrowClass, "h-8")}>
        <span>Type</span>
        <span>Name</span>
        <span>Value</span>
        <span className="w-6" />
      </div>
      {domain.records.map((record) => (
        <Fragment key={`${record.type}-${record.name}-${record.value}`}>
          <div className={cn(columns, "min-h-9 text-cms-text")}>
            <span>{record.type}</span>
            <span className="break-all font-mono">{record.name}</span>
            <span className="break-all font-mono">{record.value}</span>
            <Tooltip content="Copy value">
              <IconButton
                aria-label={`Copy the ${record.type} value`}
                className="bg-transparent shadow-none hover:bg-cms-raised"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(record.value);
                    toast.push({ tone: "success", title: "Value copied", duration: 2500 });
                  } catch {
                    toast.push({ tone: "warning", title: "Select and copy the value manually" });
                  }
                }}
              >
                <CopyIcon aria-hidden="true" size={13} />
              </IconButton>
            </Tooltip>
          </div>
        </Fragment>
      ))}
    </section>
  );
}

function Frame({ children, header }: { children: ReactNode; header: ReactNode }) {
  return (
    <section aria-label="Publishing" className="flex min-h-0 min-w-0 flex-1 flex-col bg-cms-bg">
      {header}
      {children}
    </section>
  );
}
