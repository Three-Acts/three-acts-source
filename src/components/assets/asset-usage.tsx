import { LinkSimpleIcon } from "@phosphor-icons/react";
import { assetFileVersions } from "../../cms/types";
import { cn } from "../../lib/class-names";
import { fileNameFromUrl } from "../../lib/media-files";
import { Button, Section, focusRing } from "../atoms";
import type { Asset } from "./asset-files";
import type { AssetUse, AssetUseLookup } from "./asset-uses";

export type OpenAssetUse = (collectionId: string, recordId: string) => void;

function Reference({ use, onOpen }: { use: AssetUse; onOpen: OpenAssetUse }) {
  const status = use.snapshot === "staging" ? "Staging" : use.mode === "readonly" ? "Read-only" : use.mode === "data" ? "Saved"
    : use.live ? use.working ? "Live and working" : "Live only" : "Working only";
  const label = (
    <span className="grid min-w-0 gap-0.5">
      <span className="wrap-anywhere text-cms-text">{use.recordTitle}</span>
      <span className="text-micro text-cms-subtle">{use.collectionLabel} · {use.fieldLabel} · {status}</span>
    </span>
  );
  if (use.mode === "readonly" || use.snapshot === "staging") return label;
  return (
    <button
      className={cn("flex min-w-0 items-center gap-2 rounded-cms px-1 py-1 text-left hover:bg-cms-surface", focusRing)}
      onClick={() => onOpen(use.collectionId, use.recordId)}
      type="button"
    >
      <LinkSimpleIcon aria-hidden="true" className="shrink-0 text-cms-accent" size={13} />
      {label}
    </button>
  );
}

export function AssetUsage({ asset, lookup, onOpen, retry }: {
  asset: Asset;
  lookup: AssetUseLookup | null;
  onOpen: OpenAssetUse;
  retry: () => void;
}) {
  const versions = assetFileVersions(asset.record.values);
  const earlierUses = lookup?.uses.filter(use => use.assetUrl !== asset.url) ?? [];
  return (
    <Section className="mt-4" inset={false} level={3} title="Where used in Source">
      <div className="grid gap-3 text-ui">
        {lookup === null ? <p className="m-0 text-cms-subtle" role="status">Checking pages and records…</p> : null}
        {lookup && versions.map(({ url, name: originalName }, index) => {
          const current = url === asset.url;
          const uses = lookup.uses.filter(use => use.assetUrl === url);
          const count = uses.length === 1 ? "1 place" : `${uses.length} places`;
          const name = current ? "Current file" : index === (asset.url ? 1 : 0) ? "Previous file" : "Earlier file";
          return (
            <div className="grid min-w-0 gap-1" key={url}>
              <p className="m-0 font-medium text-cms-text">{name}{lookup.complete ? ` · ${count}` : uses.length ? ` · At least ${count}` : ""}</p>
              {!current ? <p className="m-0 wrap-anywhere text-micro text-cms-subtle">{originalName || fileNameFromUrl(url)}</p> : null}
              {uses.map(use => (
                <Reference key={JSON.stringify([use.collectionId, use.recordId, use.fieldPath, use.snapshot])} use={use} onOpen={onOpen} />
              ))}
            </div>
          );
        })}
        {lookup && !lookup.complete ? (
          <div className="grid justify-items-start gap-1">
            <p className="m-0 text-cms-subtle" role="status">{lookup.problem ?? "Some uses couldn’t be checked."}</p>
            <Button onClick={retry}>Try again</Button>
          </div>
        ) : null}
        {asset.record.publishStatus === "queued_to_publish" ? (
          <p className="m-0 text-cms-pending">Replacement queued. Publish to update this image on the website.</p>
        ) : asset.record.liveValues?.file ? (
          <p className="m-0 text-cms-muted">The website uses the published replacement for earlier versions of this image.</p>
        ) : earlierUses.some(use => !use.mode || use.mode === "editorial") ? (
          <p className="m-0 text-cms-muted">To switch files, open a record and choose the current file from Assets. Publish when ready.</p>
        ) : null}
        {earlierUses.some(use => use.collectionId === "redirect-rules") ? (
          <p className="m-0 text-cms-muted">Open the redirect to update its target or evidence. Saved changes go live on the next rebuild.</p>
        ) : null}
        {lookup?.complete ? <p className="m-0 text-micro text-cms-subtle">Replacements made before file history was introduced aren’t listed.</p> : null}
      </div>
    </Section>
  );
}
