import { Fragment, useRef, useState } from "react";
import type { FormEvent, ReactNode, RefObject } from "react";
import { ArrowSquareOutIcon, ArrowsClockwiseIcon, CheckCircleIcon, ClockIcon, CopyIcon, PlusIcon, SpinnerGapIcon, StarIcon, TrashIcon, WarningIcon, XCircleIcon } from "@phosphor-icons/react";
import { normalizeDomainName } from "@three-acts/authoring/cms";
import { cn } from "../../lib/class-names";
import { useCmsConnection } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import type { SiteDomain, SiteDomainAction, SitePublishing } from "../../cms/types";
import { useSitePublishing } from "../../hooks/use-site-publishing";
import { domainNote, lastPublishText, launchCopyNotice, primaryImpact, removalImpact } from "../../lib/publishing-copy";
import { destinationUrl } from "../workspace/publish-review-data";
import { CardMenu, type CardMenuItem } from "../dashboard/card-menu";
import { Button, ConfirmDialog, eyebrowClass, IconButton, Input, ScrollArea, Tooltip, useToast } from "../atoms";
import { EditorSection } from "../editor";
import { SettingsHeader } from "../editor/settings-header";
import { Fact, FactList } from "./fact-list";
import { BuildCheck, ProductionReadiness } from "./publishing-readiness";

type Tone = "success" | "pending" | "warning" | "danger" | "muted";

const toneClass: Record<Tone, string> = {
  success: "text-cms-success",
  pending: "text-cms-pending",
  warning: "text-cms-draft",
  danger: "text-cms-danger",
  muted: "text-cms-subtle"
};

const toneIcon: Record<Tone, ReactNode> = {
  success: <CheckCircleIcon aria-hidden="true" size={13} />,
  pending: <ClockIcon aria-hidden="true" size={13} />,
  warning: <WarningIcon aria-hidden="true" size={13} />,
  danger: <XCircleIcon aria-hidden="true" size={13} />,
  muted: null
};

function StatusText({ children, spinning = false, tone }: { children: ReactNode; spinning?: boolean; tone: Tone }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-ui whitespace-nowrap", toneClass[tone])}>
      {spinning ? <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={13} /> : toneIcon[tone]}
      {children}
    </span>
  );
}

function SiteAddress({ url, addressRef }: { url: string; addressRef: RefObject<HTMLAnchorElement | null> }) {
  return (
    <Fact label="Address">
      <a
        className="flex h-6 w-full max-w-105 items-center gap-1.5 rounded-cms bg-cms-surface px-2 font-mono text-cms-muted hover:text-cms-text"
        href={url}
        ref={addressRef}
        rel="noreferrer"
        target="_blank"
      >
        <ArrowSquareOutIcon aria-hidden="true" className="shrink-0" size={12} />
        <span className="truncate">{url.replace(/\/$/, "")}</span>
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    </Fact>
  );
}

const domainStatus: Record<SiteDomain["status"], { label: string; tone: Tone }> = {
  valid: { label: "Valid configuration", tone: "success" },
  pending: { label: "Waiting for DNS", tone: "pending" },
  invalid: { label: "Invalid configuration", tone: "danger" }
};

/**
 * Settings › Publishing: the staging address Vercel gives the site, the
 * custom domains it's published to (with the DNS each still needs), and a
 * rebuild of what's already published. Nothing here is a draft: every change
 * applies to the Vercel project at once.
 */
export function PublishingSettings() {
  const { info, infoState, rebuild, refresh, running, activeTarget, setInfo } = useSitePublishing();
  const { backend: { publishing }, onSiteAddress } = useCmsConnection();
  const toast = useToast();
  const [newDomain, setNewDomain] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<{ name: string; action: SiteDomainAction | "remove" | "reconcile" } | null>(null);
  const [retiring, setRetiring] = useState<string | null>(null);
  const [removing, setRemoving] = useState<SiteDomain | null>(null);
  const [promoting, setPromoting] = useState<SiteDomain | null>(null);
  const domainList = useRef<HTMLUListElement>(null);
  const removingIndex = useRef<number | null>(null);
  const addForm = useRef<HTMLFormElement>(null);
  const stagingAddress = useRef<HTMLAnchorElement>(null);
  const productionAddress = useRef<HTMLAnchorElement>(null);

  const stageUrl = destinationUrl(info?.destinations?.staging ?? undefined);
  const productionUrl = destinationUrl(info?.destinations?.production ?? undefined);
  const hasDestination = Boolean(stageUrl || productionUrl);
  const canRebuild = hasDestination && running === null && !busy && !adding;
  const header = (
    <SettingsHeader
      action={
        <Tooltip content={!hasDestination ? "Connect a publishing destination first." : "Choose where to rebuild"}>
          {/* The wrapper keeps the tooltip reachable while the button is disabled. */}
          <span className="inline-flex">
            <Button disabled={!canRebuild} onClick={() => rebuild()}>
              <ArrowsClockwiseIcon aria-hidden="true" className={cn(running === "rebuild" && "animate-spin")} size={13} />
              Rebuild site
            </Button>
          </span>
        </Tooltip>
      }
      title="Publishing"
    />
  );

  if (!publishing || infoState !== "ready" || !info) {
    return (
      <Frame header={header}>
        <div className="grid flex-1 place-items-center p-8 text-center" role={infoState === "error" ? undefined : "status"}>
          {infoState === "error" ? (
            <div className="grid justify-items-center gap-3">
              <div className="grid gap-1">
                <p className="m-0 text-ui-lg font-semibold text-cms-text">Publishing couldn’t be loaded</p>
                <p className="m-0 text-ui text-cms-subtle">Vercel or the CMS didn’t answer. Nothing was changed.</p>
              </div>
              <Button onClick={() => void refresh()}>Try again</Button>
            </div>
          ) : (
            <p className="m-0 text-ui text-cms-subtle">{publishing ? "Loading publishing…" : "This site can’t be published from here."}</p>
          )}
        </div>
      </Frame>
    );
  }

  function applyChange(next: SitePublishing) {
    setInfo({ ...next, localSchedule: info?.localSchedule });
    if (next.domainSettings?.directory === "agency" && !next.domainSettings.syncFailed) onSiteAddress?.(next.domainSettings.siteUrl);
  }

  async function clearRetiredAddress(name: string) {
    if (!publishing?.reconcileAddress) return;
    setBusy({ name, action: "reconcile" });
    try {
      const next = await publishing.reconcileAddress(name);
      applyChange(next);
      if (next.domainSettings?.siteUrl !== null) throw new Error("Try again after checking workspace access.");
      toast.push({ tone: "success", title: "Workspace address cleared", duration: 5000 });
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) addForm.current?.querySelector("input")?.focus();
      });
    } catch (error) {
      toast.push({ tone: "warning", title: "Couldn’t clear the address", description: describeCmsError(error) });
      void refresh(true);
    } finally {
      setBusy(null);
    }
  }

  async function addDomain(event: FormEvent) {
    event.preventDefault();
    if (!publishing || adding) return;
    let name: string;
    try {
      // Checked here first so an empty or mistyped entry is answered at once.
      name = normalizeDomainName(newDomain);
    } catch (error) {
      toast.push({ tone: "error", emphasis: "tinted", title: "Couldn’t add the domain", description: describeCmsError(error) });
      return;
    }
    setAdding(true);
    try {
      const next = await publishing.addDomain(name);
      applyChange(next);
      const added = next.domains.find((domain) => !info?.domains.some(({ name }) => name === domain.name));
      setNewDomain("");
      toast.push({
        tone: "success",
        title: `Added ${added?.name ?? "the domain"}`,
        description: added && added.status !== "valid" ? "Add the DNS record shown below at your domain provider." : "It serves the site now.",
        duration: 6000
      });
    } catch (error) {
      toast.push({ tone: "error", emphasis: "tinted", title: "Couldn’t add the domain", description: describeCmsError(error) });
    } finally {
      setAdding(false);
    }
  }

  async function runAction(domain: SiteDomain, action: SiteDomainAction | "remove") {
    if (!publishing) return;
    setBusy({ name: domain.name, action });
    try {
      const next = action === "remove" ? await publishing.removeDomain(domain.name) : await publishing.domainAction(domain.name, action);
      applyChange(next);
      const after = next.domains.find(({ name }) => name === domain.name);
      if (next.domainSettings?.syncFailed) toast.push({ tone: "warning", title: "Hosting updated", description: "The workspace address couldn’t be updated. Check Publishing to try again." });
      else if (action === "remove") toast.push({ tone: "success", title: `Removed ${domain.name}`, duration: 5000 });
      else if (action === "primary") {
        const available = next.destinations?.production;
        toast.push({
          tone: after?.primary && available ? "success" : "warning",
          title: after?.primary ? `${domain.name} is the primary domain` : "Primary domain change unconfirmed",
          description: available ? "Production publishing is connected." : "Check Production settings before publishing.",
          duration: 6000
        });
      }
      else if (after?.status === "valid") toast.push({ tone: "success", title: `${domain.name} is set up`, description: "It serves the site now.", duration: 6000 });
      else toast.push({ tone: "warning", title: `${domain.name} doesn’t point to Vercel yet`, description: "Check the record at your domain provider. It can take a few minutes to update.", duration: 8000 });
      return next;
    } catch (error) {
      void refresh(true);
      toast.push({
        tone: "error",
        emphasis: "tinted",
        title: action === "remove" ? `Couldn’t remove ${domain.name}` : action === "primary" ? `Couldn’t make ${domain.name} primary` : `Couldn’t check ${domain.name}`,
        description: describeCmsError(error)
      });
    } finally {
      setBusy(null);
    }
  }

  function nextControl(index: number) {
    const rows = domainList.current?.children;
    const row = rows?.item(index) ?? domainList.current?.lastElementChild;
    return row?.querySelector("button") ?? addForm.current?.querySelector("input");
  }

  // A fast response can remove the trigger while the dialog is still closing.
  // Otherwise let the dialog return focus first and move it only if the trigger disappears.
  async function removeDomain(domain: SiteDomain) {
    const index = info?.domains.indexOf(domain) ?? 0;
    removingIndex.current = index;
    const next = await runAction(domain, "remove");
    if (next && !next.domains.some(({ name }) => name === domain.name)) {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) nextControl(index)?.focus();
      });
    }
  }

  function menuItems(domain: SiteDomain): CardMenuItem[] {
    const items: CardMenuItem[] = [];
    if (!domain.primary) {
      items.push({ label: "Set as primary domain", icon: <StarIcon aria-hidden="true" size={13} />, disabled: domain.status !== "valid", onSelect: () => setPromoting(domain) });
    }
    if (domain.status === "valid") {
      items.push({ label: "Open in a new tab", icon: <ArrowSquareOutIcon aria-hidden="true" size={13} />, onSelect: () => window.open(domain.primary && productionUrl ? productionUrl : `https://${domain.name}`, "_blank", "noopener") });
    } else {
      items.push({ label: "Check DNS again", icon: <ArrowsClockwiseIcon aria-hidden="true" size={13} />, onSelect: () => void runAction(domain, "verify") });
    }
    items.push({ label: "Remove domain", icon: <TrashIcon aria-hidden="true" size={13} />, danger: true, onSelect: () => setRemoving(domain) });
    return items;
  }

  const productionStatus = activeTarget === "production" ? "building" : info.status;
  const needsDns = info.domains.filter((domain) => domain.records.length > 0);
  const redirectsHere = removing ? info.domains.filter(({ redirectTo }) => redirectTo === removing.name).map(({ name }) => name) : [];

  return (
    <Frame header={header}>
      <ScrollArea className="min-h-0 flex-1">
        <EditorSection title="Staging">
          <p className="m-0 mb-4 text-ui text-cms-muted">Publish to Staging to share changes for review. They stay in the queue until you publish to Production.</p>
          <FactList>
            {stageUrl ? <SiteAddress addressRef={stagingAddress} url={stageUrl} /> : <Fact label="Address">Staging needs a separate Vercel project. The website address on the dashboard opens the main site.</Fact>}
            {activeTarget === "staging" ? <Fact label="Status"><StatusText spinning tone="pending">Rebuilding</StatusText></Fact> : null}
          </FactList>
          <BuildCheck target="staging" addressRef={stagingAddress} />
        </EditorSection>

        <EditorSection title="Production">
          {info.homepageSource === "launch" ? <p className="m-0 mb-3 text-ui text-cms-text">{launchCopyNotice}</p> : null}
          {productionUrl ? (
            <FactList>
              <SiteAddress addressRef={productionAddress} url={productionUrl} />
              <Fact label="Status">
                {productionStatus === "building" ? (
                  <StatusText tone="pending">Rebuilding</StatusText>
                ) : productionStatus === "failed" ? (
                  <StatusText tone="warning">{info.lastPublish ? "Live · last rebuild failed" : "The last build failed"}</StatusText>
                ) : info.rebuildCanonical ? (
                  <StatusText tone="warning">Rebuild needed</StatusText>
                ) : productionStatus === "live" ? (
                  <StatusText tone="success">Live</StatusText>
                ) : (
                  <StatusText tone="muted">{info.connected ? "No verified publication" : "Not connected"}</StatusText>
                )}
              </Fact>
              <Fact label="Last published">
                <span className="tabular-nums">{info.homepageSource === "launch" ? "No CMS publication yet" : info.connected && !info.lastPublish ? "Unconfirmed" : lastPublishText(info.lastPublish)}</span>
              </Fact>
            </FactList>
          ) : info.domainSettings?.verificationOrigin !== undefined && info.domains.some((domain) => domain.primary && domain.status === "valid") ? (
            <p className="m-0 text-ui font-medium text-cms-text">Production publishing unavailable</p>
          ) : (
            <p className="m-0 text-ui text-cms-muted">{info.connected ? "The main Vercel project is connected. Verify a custom domain to enable Production publishing." : "Connect the website and verify a custom domain to enable Production publishing."}</p>
          )}
          <ProductionReadiness
            addressRef={productionAddress}
            disabled={Boolean(busy || adding || running)}
            info={info}
            onRetire={publishing.reconcileAddress ? setRetiring : undefined}
            onSync={(domain) => void runAction(domain, "verify")}
          />
          <BuildCheck target="production" addressRef={productionAddress} />
        </EditorSection>

        <EditorSection title="Custom domains">
          {info.managesDomains === false ? (
            <p className="m-0 text-ui text-cms-muted">Contact a workspace administrator to change domains.</p>
          ) : !info.connected ? (
            <p className="m-0 text-ui text-cms-subtle">Domains can be added once the site is connected to a Vercel project. Ask your agency to finish setup.</p>
          ) : (
            <div className="grid gap-3">
              {info.domains.length === 0 ? (
                <p className="m-0 text-ui text-cms-muted">No custom domain connected yet.</p>
              ) : (
                <ul aria-label="Domains" ref={domainList} className="m-0 list-none divide-y divide-cms-line overflow-hidden rounded-cms-lg border border-cms-line-strong p-0">
                  {info.domains.map((domain) => {
                    const checking = busy?.name === domain.name;
                    return (
                      <li className="flex items-center gap-3 px-3 py-2" key={domain.name}>
                        <div className="min-w-0 flex-1">
                          <p className="m-0 truncate text-ui text-cms-text">{domain.name}</p>
                          <p className="m-0 mt-0.5 truncate text-ui text-cms-muted">{domainNote(domain)}</p>
                        </div>
                        {checking ? (
                          <StatusText spinning tone="muted">
                            {busy?.action === "verify" ? "Checking…" : busy?.action === "remove" ? "Removing…" : "Updating…"}
                          </StatusText>
                        ) : (
                          <StatusText tone={domainStatus[domain.status].tone}>{domainStatus[domain.status].label}</StatusText>
                        )}
                        <CardMenu
                          items={menuItems(domain).map((item) => ({ ...item, disabled: item.disabled || Boolean(busy || running || adding) }))}
                          label={`${domain.name} actions`}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}

              {needsDns.map((domain) => (
                <DnsRecords domain={domain} key={domain.name} showName={needsDns.length > 1} />
              ))}

              <form className="flex items-center gap-2" ref={addForm} onSubmit={(event) => void addDomain(event)}>
                <Input
                  aria-label="Domain to add"
                  autoCapitalize="none"
                  autoComplete="off"
                  className="w-80"
                  disabled={Boolean(adding || busy || running)}
                  onChange={(event) => setNewDomain(event.target.value)}
                  placeholder="example.com"
                  spellCheck={false}
                  value={newDomain}
                />
                <Button disabled={Boolean(adding || busy || running)} type="submit">
                  {adding ? <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={13} /> : <PlusIcon aria-hidden="true" size={13} />}
                  {adding ? "Adding…" : "Add domain"}
                </Button>
              </form>
            </div>
          )}
        </EditorSection>
      </ScrollArea>

      <ConfirmDialog
        confirmLabel="Clear address"
        finalFocus={() => info.domainSettings?.siteUrl ? true : addForm.current?.querySelector("input") ?? true}
        description={`Only continue if ${retiring ?? "this domain"} is retired. The workspace link and default checkout return address will be removed. Explicit payment settings and hosting will stay unchanged.`}
        onConfirm={() => { if (retiring) void clearRetiredAddress(retiring); }}
        onOpenChange={(open) => { if (!open) setRetiring(null); }}
        open={retiring !== null}
        title="Clear the workspace address?"
      />
      <ConfirmDialog
        confirmLabel="Set as primary"
        confirmVariant="primary"
        description={promoting ? primaryImpact(info, promoting) : ""}
        onConfirm={() => { if (promoting) void runAction(promoting, "primary"); }}
        onOpenChange={(open) => { if (!open) setPromoting(null); }}
        open={promoting !== null}
        title={promoting ? `Make ${promoting.name} primary?` : "Change primary domain?"}
      />
      <ConfirmDialog
        confirmLabel="Remove"
        finalFocus={() => {
          const index = removingIndex.current;
          removingIndex.current = null;
          return index === null ? true : nextControl(index) ?? true;
        }}
        description={
          removing
            ? `Visitors at ${removing.name} will no longer reach the site${redirectsHere.length > 0 ? `, and ${redirectsHere.join(" and ")} will stop redirecting to it` : ""}. ${removalImpact(info.domainSettings, removing.name)}`
            : ""
        }
        onConfirm={() => {
          if (removing) void removeDomain(removing);
        }}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        open={removing !== null}
        title={removing ? `Remove ${removing.name}?` : "Remove domain?"}
      />
    </Frame>
  );
}

/** The records to add at the domain provider, each with a copy button for its value. */
function DnsRecords({ domain, showName }: { domain: SiteDomain; showName: boolean }) {
  const toast = useToast();
  const columns = "grid grid-cols-[5.5rem_10rem_minmax(0,1fr)_auto] items-center gap-3";
  return (
    <section aria-label={`DNS records for ${domain.name}`} className="rounded-cms-lg border border-cms-line-strong bg-cms-surface px-3 py-2 text-ui">
      {showName ? <p className="m-0 mb-1 font-medium text-cms-text">{domain.name}</p> : null}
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
            <span className="truncate">{record.name}</span>
            <span className="break-all">{record.value}</span>
            <Tooltip content="Copy value">
              <IconButton
                aria-label={`Copy the ${record.type} value`}
                className="bg-transparent shadow-none hover:bg-cms-raised"
                onClick={() => {
                  void navigator.clipboard?.writeText(record.value).then(() => toast.push({ tone: "success", title: "Value copied", duration: 2500 }));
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
