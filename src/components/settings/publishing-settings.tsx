import { Fragment, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { CheckCircle2, Clock3, Copy, ExternalLink, Loader2, Plus, RefreshCw, Star, Trash2, TriangleAlert, XCircle } from "lucide-react";
import { normalizeDomainName } from "@three-acts/authoring/cms";
import { cn } from "../../lib/class-names";
import { useCmsBackend } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import type { SiteDomain, SiteDomainAction } from "../../cms/types";
import { useSitePublishing } from "../../hooks/use-site-publishing";
import { domainNote, lastPublishText } from "../../lib/publishing-copy";
import { CardMenu, type CardMenuItem } from "../dashboard/card-menu";
import { Button, ConfirmDialog, eyebrowClass, IconButton, Input, ScrollArea, Tooltip, useToast } from "../atoms";
import { EditorSection } from "../editor";
import { SettingsHeader } from "../editor/settings-header";
import { Fact, FactList } from "./fact-list";

type Tone = "success" | "pending" | "warning" | "danger" | "muted";

const toneClass: Record<Tone, string> = {
  success: "text-cms-success",
  pending: "text-cms-pending",
  warning: "text-cms-draft",
  danger: "text-cms-danger",
  muted: "text-cms-subtle"
};

const toneIcon: Record<Tone, ReactNode> = {
  success: <CheckCircle2 aria-hidden="true" size={13} />,
  pending: <Clock3 aria-hidden="true" size={13} />,
  warning: <TriangleAlert aria-hidden="true" size={13} />,
  danger: <XCircle aria-hidden="true" size={13} />,
  muted: null
};

function StatusText({ children, spinning = false, tone }: { children: ReactNode; spinning?: boolean; tone: Tone }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", toneClass[tone])}>
      {spinning ? <Loader2 aria-hidden="true" className="animate-spin" size={13} /> : toneIcon[tone]}
      {children}
    </span>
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
  const { info, infoState, rebuild, refresh, running, setInfo } = useSitePublishing();
  const { publishing } = useCmsBackend();
  const toast = useToast();
  const [newDomain, setNewDomain] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<{ name: string; action: SiteDomainAction | "remove" } | null>(null);
  const [removing, setRemoving] = useState<SiteDomain | null>(null);

  const canRebuild = Boolean(info?.rebuild) && running === null;
  const header = (
    <SettingsHeader
      action={
        <Tooltip content={info && !info.rebuild ? "Rebuild isn’t set up for this site yet." : "Rebuild the site with what’s published"}>
          {/* The wrapper keeps the tooltip reachable while the button is disabled. */}
          <span className="inline-flex">
            <Button disabled={!canRebuild} onClick={rebuild}>
              <RefreshCw aria-hidden="true" className={cn(running === "rebuild" && "animate-spin")} size={13} />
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
      setInfo(next);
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
      setInfo(next);
      const after = next.domains.find(({ name }) => name === domain.name);
      if (action === "remove") toast.push({ tone: "success", title: `Removed ${domain.name}`, duration: 5000 });
      else if (action === "primary") {
        const previous = info?.domains.find((entry) => entry.primary)?.name;
        toast.push({ tone: "success", title: `${domain.name} is the primary domain`, description: previous ? `${previous} now redirects to it.` : undefined, duration: 6000 });
      }
      else if (after?.status === "valid") toast.push({ tone: "success", title: `${domain.name} is set up`, description: "It serves the site now.", duration: 6000 });
      else toast.push({ tone: "warning", title: `${domain.name} doesn’t point to Vercel yet`, description: "Check the record at your domain provider. It can take a few minutes to update.", duration: 8000 });
    } catch (error) {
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

  function menuItems(domain: SiteDomain): CardMenuItem[] {
    const items: CardMenuItem[] = [];
    if (!domain.primary) {
      items.push({ label: "Set as primary domain", icon: <Star size={13} />, disabled: domain.status !== "valid", onSelect: () => void runAction(domain, "primary") });
    }
    if (domain.status === "valid") {
      items.push({ label: "Open in a new tab", icon: <ExternalLink size={13} />, onSelect: () => window.open(`https://${domain.name}`, "_blank", "noopener") });
    } else {
      items.push({ label: "Check DNS again", icon: <RefreshCw size={13} />, onSelect: () => void runAction(domain, "verify") });
    }
    items.push({ label: "Remove domain", icon: <Trash2 size={13} />, danger: true, onSelect: () => setRemoving(domain) });
    return items;
  }

  const stagingStatus = running ? "building" : info.status;
  const needsDns = info.domains.filter((domain) => domain.records.length > 0);
  const redirectsHere = removing ? info.domains.filter(({ redirectTo }) => redirectTo === removing.name).map(({ name }) => name) : [];

  return (
    <Frame header={header}>
      <ScrollArea className="min-h-0 flex-1">
        <EditorSection title="Staging">
          <p className="m-0 mb-4 text-ui text-cms-muted">Every publish goes here first. Vercel gives the site this address, so it can’t be changed.</p>
          <FactList>
            <Fact label="Address">
              {info.stagingUrl ? (
                <a
                  className="flex h-6 w-full max-w-105 items-center gap-1.5 rounded-cms bg-cms-surface px-2 font-mono text-cms-muted hover:text-cms-text"
                  href={info.stagingUrl}
                  rel="noreferrer"
                  target="_blank"
                >
                  <ExternalLink aria-hidden="true" className="shrink-0" size={12} />
                  <span className="truncate">{info.stagingUrl}</span>
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : (
                <span className="text-cms-subtle">Not connected to Vercel yet. Ask your agency to finish setup.</span>
              )}
            </Fact>
            <Fact label="Status">
              {stagingStatus === "building" ? (
                <StatusText tone="pending">Rebuilding</StatusText>
              ) : stagingStatus === "failed" ? (
                <StatusText tone="warning">{info.lastPublish ? "Live · last rebuild failed" : "The last build failed"}</StatusText>
              ) : stagingStatus === "live" ? (
                <StatusText tone="success">Live</StatusText>
              ) : (
                <StatusText tone="muted">{info.connected ? "Not published yet" : "Not connected"}</StatusText>
              )}
            </Fact>
            <Fact label="Last published">
              <span className="tabular-nums">{lastPublishText(info.lastPublish)}</span>
            </Fact>
          </FactList>
        </EditorSection>

        <EditorSection title="Production">
          <p className="m-0 mb-4 text-ui text-cms-muted">
            Add a domain you own to publish the site at your own address. It’s added to Vercel for you, and every publish updates it too.
          </p>
          {!info.connected ? (
            <p className="m-0 text-ui text-cms-subtle">Domains can be added once the site is connected to a Vercel project. Ask your agency to finish setup.</p>
          ) : (
            <div className="grid gap-3">
              {info.domains.length === 0 ? (
                <p className="m-0 text-ui text-cms-muted">No custom domain yet, so the site is only on its staging address.</p>
              ) : (
                <ul aria-label="Domains" className="m-0 list-none divide-y divide-cms-line overflow-hidden rounded-cms-lg border border-cms-line-strong p-0">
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
                        <CardMenu items={menuItems(domain).map((item) => ({ ...item, disabled: item.disabled || busy !== null }))} label={`${domain.name} actions`} />
                      </li>
                    );
                  })}
                </ul>
              )}

              {needsDns.map((domain) => (
                <DnsRecords domain={domain} key={domain.name} showName={needsDns.length > 1} />
              ))}

              <form className="flex items-center gap-2" onSubmit={(event) => void addDomain(event)}>
                <Input
                  aria-label="Domain to add"
                  autoCapitalize="none"
                  autoComplete="off"
                  className="w-80"
                  disabled={adding}
                  onChange={(event) => setNewDomain(event.target.value)}
                  placeholder="example.com"
                  spellCheck={false}
                  value={newDomain}
                />
                <Button disabled={adding} type="submit">
                  {adding ? <Loader2 aria-hidden="true" className="animate-spin" size={13} /> : <Plus aria-hidden="true" size={13} />}
                  {adding ? "Adding…" : "Add domain"}
                </Button>
              </form>
            </div>
          )}
        </EditorSection>
      </ScrollArea>

      <ConfirmDialog
        confirmLabel="Remove"
        description={
          removing
            ? `Visitors at ${removing.name} will no longer reach the site${redirectsHere.length > 0 ? `, and ${redirectsHere.join(" and ")} will stop redirecting to it` : ""}. You can add it again later.`
            : ""
        }
        onConfirm={() => {
          if (removing) void runAction(removing, "remove");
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
                <Copy aria-hidden="true" size={13} />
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
