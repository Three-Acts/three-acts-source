/* eslint-disable react-refresh/only-export-components */
import type { ReactNode } from "react";
import { ExternalLink, Play, RefreshCw, Trash2 } from "lucide-react";
import { cn } from "../../lib/class-names";
import { Button } from "./button";
import { matchesAccept } from "./file-utils";
import { buttonVariants, fileLabelFocusRing, focusRing } from "./styles";

type RootProps = {
  children: ReactNode;
  label: string;
  stackOnNarrow?: boolean;
};

function Root({ children, label, stackOnNarrow }: RootProps) {
  return (
    <article
      aria-label={label}
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)] items-stretch gap-2 rounded-cms border border-cms-track bg-cms-surface p-2",
        stackOnNarrow && "max-[520px]:grid-cols-1"
      )}
    >
      {children}
    </article>
  );
}

function Preview({ children, aspectRatio }: { children: ReactNode; aspectRatio?: number }) {
  if (aspectRatio) {
    // The details column owns row height; the image's ratio sets the preview
    // width from that height. A square avatar can therefore grow with a taller
    // alt/action stack without leaving a strip under it.
    // On narrow screens, bound both dimensions while keeping the same ratio;
    // a fixed square frame would add an empty strip to landscape previews.
    return <div className="relative aspect-[var(--asset-ratio)] h-full min-h-0 w-auto self-stretch overflow-hidden rounded-cms bg-cms-bg max-[520px]:mx-auto max-[520px]:h-auto max-[520px]:w-[min(10rem,calc(10rem*var(--asset-ratio)))] max-[520px]:self-start" style={{ "--asset-ratio": aspectRatio } as React.CSSProperties}>{children}</div>;
  }

  // File and video tiles (Figma FileCard / Preview) are 156 × 88 beside the
  // full details and scale with them, e.g. to 117 × 66 when read-only.
  // Children fill it absolutely, so an image or video's own size never sets the row height.
  return <div className="relative aspect-[39/22] h-full min-h-0 w-auto self-stretch overflow-hidden rounded-cms bg-cms-bg [&>img,&>video]:absolute [&>img,&>video]:inset-0">{children}</div>;
}

function Icon({ children }: { children: ReactNode }) {
  return <div className="grid h-full w-full place-items-center">{children}</div>;
}

function Details({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 content-start gap-1.5">{children}</div>;
}

function Title({ children }: { children: ReactNode }) {
  return <p className="m-0 truncate text-ui font-medium text-cms-text">{children}</p>;
}

function Meta({ children }: { children: ReactNode }) {
  return <p className="m-0 truncate text-ui text-cms-subtle">{children}</p>;
}

function Caption({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-1.5">{children}</div>;
}

type ReplaceProps = {
  accept?: string;
  /** The `RejectedNote` id while a refused file is shown. */
  describedBy?: string;
  inputId: string;
  isUploading?: boolean;
  /** What is replaced, e.g. "cover image" (see `assetObjectName`); names the control "Replace cover image". */
  object?: string;
  onFile: (file: File) => void;
  onRejected?: () => void;
};

function Replace({ accept, describedBy, inputId, isUploading, object, onFile, onRejected }: ReplaceProps) {
  return (
    <label
      className={cn(buttonVariants({ variant: "normal" }), isUploading ? "cursor-not-allowed opacity-50" : "cursor-pointer", fileLabelFocusRing)}
    >
      <RefreshCw aria-hidden="true" size={13} />
      Replace
      <input
        accept={accept}
        aria-describedby={describedBy}
        aria-label={object ? `Replace ${object}` : undefined}
        className="sr-only"
        disabled={isUploading}
        id={inputId}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            if (matchesAccept(file, accept)) {
              onFile(file);
            } else {
              onRejected?.();
            }
          }
          event.target.value = "";
        }}
        type="file"
      />
    </label>
  );
}

/** `object` names what is deleted ("Delete cover image"); the visible text stays the short verb. */
function Delete({ onClick, label = "Delete", object }: { onClick?: () => void; label?: string; object?: string }) {
  if (!onClick) {
    return null;
  }
  return (
    <Button aria-label={object ? `${label} ${object}` : undefined} onClick={onClick} variant="danger-subtle">
      <Trash2 aria-hidden="true" size={13} />
      {label}
    </Button>
  );
}

type OpenLinkProps = {
  href: string;
  /** Spelled out for screen readers, e.g. "Play launch.mp4 in new tab". */
  label: string;
  children: ReactNode;
  /** Videos play; everything else opens. */
  play?: boolean;
  /** Read-only cards have no actions, so the link is the card's button. */
  asButton?: boolean;
};

/** Opens the file in a new tab (Figma FileCard / Open link): an icon and a muted label, or a button when read-only. */
function OpenLink({ asButton, href, label, children, play }: OpenLinkProps) {
  if (asButton) {
    return (
      <a aria-label={label} className={cn(buttonVariants({ variant: "normal" }), "w-fit", focusRing)} href={href} rel="noreferrer" target="_blank">
        {play ? <Play aria-hidden="true" className="fill-current" size={11} /> : <ExternalLink aria-hidden="true" size={13} />}
        {children}
      </a>
    );
  }
  return (
    <a aria-label={label} className={cn("flex w-fit max-w-full items-center gap-1 rounded-cms text-ui font-medium text-cms-muted hover:text-cms-text", focusRing)} href={href} rel="noreferrer" target="_blank">
      <ExternalLink aria-hidden="true" className="shrink-0" size={12} />
      <span className="truncate">{children}</span>
    </a>
  );
}

/**
 * The refusal for a file that fails `accept`. `role="alert"` announces it when
 * it appears; controls also point their file input or Browse button at `id`
 * (`aria-describedby`), so it is read again on return to the control.
 */
function RejectedNote({ id, visible }: { id?: string; visible: boolean }) {
  if (!visible) {
    return null;
  }
  return (
    <p className="m-0 text-ui text-cms-danger" id={id} role="alert">
      That file type isn&apos;t accepted here.
    </p>
  );
}

/** Id for a control's `RejectedNote`, derived from its file input id. */
export function rejectedNoteId(inputId: string) {
  return `${inputId}-rejected`;
}

/**
 * Composable populated-asset tile: the square-left/details-right card the
 * single image, video, and file controls all share. Callers compose only
 * the pieces they need — `ImageCard` keeps `Caption` (alt text) and
 * `Replace`/`Delete` also serve the gallery's image menu, while video/file use
 * `Icon` + `OpenLink` and no `Caption`.
 */
export const AssetTile = {
  Root,
  Preview,
  Icon,
  Details,
  Title,
  Meta,
  Caption,
  Actions,
  Replace,
  Delete,
  OpenLink,
  RejectedNote
};
