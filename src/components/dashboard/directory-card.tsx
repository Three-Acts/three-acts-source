import { useId, useState, type DragEventHandler, type MouseEventHandler, type ReactNode } from "react";
import { GlobeIcon, WarningIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { websiteHost } from "../../lib/format";
import { Avatar, iconButtonVariants, Skeleton, Tooltip } from "../atoms";
import { DashboardIcon } from "./dashboard-icon";
import type { DirectoryView } from "./page-header";

/** A site that can't open yet: its card opens the ⋯ menu instead. */
type BlockedCard = {
  menuOpen: boolean;
  onOpenMenu: () => void;
  /** What's wrong. The card's second line turns orange, with this as its tooltip. */
  reason?: string;
};

type DirectoryCardProps = {
  /** The ⋯ menu. */
  menu?: ReactNode;
  blocked?: BlockedCard;
  drag?: { onDragStart: DragEventHandler<HTMLLIElement>; onDragEnd: () => void };
  detail: string;
  href: string;
  /** Keeps a plain click inside the dashboard; omit for a full page load (opening the editor). */
  onOpen?: MouseEventHandler<HTMLAnchorElement>;
  name: string;
  view: DirectoryView;
} & (
  | { kind: "workspace"; logoUrl?: string; /** One tile per site, up to four: its preview image when it has one. */ tiles: (string | undefined)[] }
  | { kind: "site"; previewImageUrl?: string; /** The live website, for the Visit button. */ siteUrl?: string }
);

/** The whole card opens it; the buttons sit above that link. */
const cardClass = cn(
  "group/card relative flex overflow-hidden rounded-cms-lg border border-cms-line-strong bg-cms-surface transition-colors hover:border-cms-track has-data-[popup-open]:border-cms-track",
  "has-[[data-card-link]:focus-visible]:outline-2 has-[[data-card-link]:focus-visible]:outline-offset-2 has-[[data-card-link]:focus-visible]:outline-solid has-[[data-card-link]:focus-visible]:outline-cms-accent"
);
/** Stretches the card's link or button over the whole card. */
const stretchClass = "outline-none after:absolute after:inset-0 after:content-['']";

function Thumbnail({ src, large }: { src?: string; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <DashboardIcon name={large ? "monitor-32" : "monitor"} />;
  return (
    <img alt="" className="size-full object-cover object-top" decoding="async" draggable={false} loading="lazy"
      onError={() => setFailed(true)} referrerPolicy="no-referrer" src={src} />
  );
}

/** The name and second line of a card that opens its menu. The line is the button, so its tooltip sits under it and works from the keyboard. */
function BlockedText({ blocked: { menuOpen, onOpenMenu, reason }, detail, name }: { blocked: BlockedCard; detail: string; name: string }) {
  const id = useId();
  const button = (
    <button
      aria-describedby={reason && `${id}-reason`}
      aria-expanded={menuOpen}
      aria-haspopup="menu"
      aria-labelledby={`${id}-name ${id}-detail`}
      className={cn("flex max-w-full items-center gap-1 self-start text-ui", reason ? "text-cms-draft" : "text-cms-subtle", stretchClass)}
      data-card-link=""
      onClick={onOpenMenu}
      type="button"
    >
      {reason ? <WarningIcon aria-hidden="true" className="shrink-0" size={16} /> : null}
      <span className="truncate" id={`${id}-detail`}>{detail}</span>
    </button>
  );
  return (
    <>
      <span className="truncate text-ui-lg font-semibold text-cms-text" id={`${id}-name`}>{name}</span>
      {reason ? <Tooltip align="start" content={reason}>{button}</Tooltip> : button}
      {reason ? <span hidden id={`${id}-reason`}>{reason}</span> : null}
    </>
  );
}

/** A client workspace or a site on the dashboard, as a grid card or a list row. */
export function DirectoryCard(props: DirectoryCardProps) {
  const { blocked, detail, href, menu, name, onOpen, view } = props;
  const drag = props.drag && { draggable: true, ...props.drag };
  const visit = props.kind === "site" && props.siteUrl ? props.siteUrl : undefined;
  const mark = props.kind === "workspace"
    ? <Avatar name={name} shape="workspace" size={view === "grid" ? "md" : "lg"} src={props.logoUrl} />
    : view === "list"
      ? <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-cms border border-cms-line-strong bg-cms-raised text-cms-muted"><Thumbnail key={props.previewImageUrl} src={props.previewImageUrl} /></span>
      : <Avatar name={name} shape="workspace" size="md" />;

  const text = (
    <div className="flex min-w-0 flex-1 flex-col">
      {blocked ? <BlockedText blocked={blocked} detail={detail} name={name} /> : (
        <>
          <a className={cn("truncate text-ui-lg font-semibold text-cms-text", stretchClass)} data-card-link="" draggable={drag ? false : undefined} href={href} onClick={onOpen}>
            {name}
          </a>
          <span className="truncate text-ui text-cms-subtle">{detail}</span>
        </>
      )}
    </div>
  );

  const actions = (
    <div className="relative z-10 flex shrink-0 items-center gap-1">
      {visit ? (
        <Tooltip content={`Visit ${websiteHost(visit)}`}>
          <a aria-label={`Visit ${websiteHost(visit)}`} className={iconButtonVariants({ tone: "bare", size: "sm" })} href={visit} rel="noreferrer" target="_blank">
            <GlobeIcon aria-hidden="true" size={14} />
          </a>
        </Tooltip>
      ) : null}
      {menu}
    </div>
  );

  if (view === "list") {
    return (
      <li {...drag} className={cn(cardClass, "h-14.5 items-center gap-3 pl-2 pr-3")}>
        {mark}
        {text}
        {actions}
      </li>
    );
  }

  return (
    <li {...drag} className={cn(cardClass, "flex-col")}>
      {props.kind === "workspace" ? (
        <div className="grid aspect-[336/212] grid-cols-2 content-start gap-1 border-b border-cms-line-strong bg-cms-raised p-1">
          {props.tiles.slice(0, 4).map((image, index) => (
            <span className="grid aspect-[13/8] place-items-center overflow-hidden rounded-cms-sm bg-cms-surface text-cms-muted" key={index}>
              <Thumbnail key={image} src={image} />
            </span>
          ))}
        </div>
      ) : (
        <div className="grid aspect-[336/210] place-items-center overflow-hidden border-b border-cms-line-strong bg-cms-raised text-cms-muted">
          <Thumbnail key={props.previewImageUrl} large src={props.previewImageUrl} />
        </div>
      )}
      <div className="flex items-center gap-3 px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {mark}
          {text}
        </div>
        {actions}
      </div>
    </li>
  );
}

/** A card's shape while the directory loads. */
export function DirectoryCardSkeleton({ view }: { view: DirectoryView }) {
  if (view === "list") {
    return (
      <li aria-hidden="true" className="flex h-14.5 items-center gap-3 rounded-cms-lg border border-cms-line-strong bg-cms-surface pl-2 pr-3">
        <Skeleton className="size-10 rounded-cms" />
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-35" />
          <Skeleton className="h-2.5 w-20" />
        </div>
      </li>
    );
  }
  return (
    <li aria-hidden="true" className="flex flex-col overflow-hidden rounded-cms-lg border border-cms-line-strong bg-cms-surface">
      <div className="aspect-[336/212] border-b border-cms-line-strong bg-cms-raised" />
      <div className="flex items-center gap-2 px-3 py-2">
        <Skeleton className="size-9 rounded-cms" />
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-35" />
          <Skeleton className="h-2.5 w-20" />
        </div>
      </div>
    </li>
  );
}
