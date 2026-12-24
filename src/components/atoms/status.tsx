import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import type { ListColumnTone, PublishStatus } from "../../cms/types";
import { LIVE_MARKER_HINT, showsLiveMarker, statusGlyphs, statusLabels, toneGlyphs } from "./status-meta";
import { statusTextVariants, toneTextVariants } from "./styles";
import { Tooltip } from "./tooltip";

const liveMarkerClass = "absolute -right-0.5 bottom-0 size-1.5 rounded-full border border-cms-surface bg-cms-success forced-colors:forced-color-adjust-none forced-colors:bg-[Highlight]";

type PublishStatusBadgeProps = {
  status: PublishStatus;
  /**
   * The record has a live snapshot (`liveValues`). Drafts and queued changes
   * then carry a live dot: the last published version is still on the site.
   */
  live?: boolean;
  /**
   * Glyph (plus the live indicator) without the label, for narrow lists. The
   * caller supplies the full status as a tooltip and accessible description
   * on the row (see `statusSummary`), so the badge itself is presentational.
   */
  compact?: boolean;
  className?: string;
};

/** Any other state (an order's fulfilment or payment status): its label and a tone. */
type ToneBadgeProps = {
  tone: ListColumnTone;
  label: string;
  /** A shape other than the tone's own, e.g. a warning triangle for something to review. */
  icon?: PhosphorIcon;
  /** The glyph alone, for narrow lists. As with a publish status, the row says what it means. */
  compact?: boolean;
  className?: string;
};

type StatusBadgeProps = PublishStatusBadgeProps | ToneBadgeProps;

/** The status shape on its own, coloured like the badge. */
export function StatusGlyph({ status, size = 13 }: { status: PublishStatus; size?: number }) {
  const Glyph = statusGlyphs[status];
  return (
    <span className={cn(statusTextVariants({ status }), "gap-0")}>
      <Glyph aria-hidden="true" className="shrink-0" size={size} />
    </span>
  );
}

/**
 * One status display for every surface: a glyph whose shape survives forced
 * colors, then the label. Publish statuses add a compact live dot when a draft
 * or queued change sits over a version that is still on the site; other
 * states (orders) pass a label and a tone and get the same shape language.
 */
export function StatusBadge(props: StatusBadgeProps) {
  if ("tone" in props) {
    const Glyph = props.icon ?? toneGlyphs[props.tone];
    return (
      <span className={cn(toneTextVariants({ tone: props.tone }), props.className)}>
        <Glyph aria-hidden="true" className="shrink-0" size={13} />
        {props.compact ? null : <span className="min-w-0 truncate">{props.label}</span>}
      </span>
    );
  }

  const { className, compact, live, status } = props;
  const Glyph = statusGlyphs[status];
  const marker = showsLiveMarker(status, live);

  if (compact) {
    return (
      <span aria-hidden="true" className={cn(statusTextVariants({ status }), "gap-0", className)}>
        <span className="relative inline-flex size-4 shrink-0 items-center justify-center">
          <Glyph className="shrink-0" size={13} />
          {marker ? (
            <Tooltip content={LIVE_MARKER_HINT}>
              <span aria-label="Live version on the site" className={liveMarkerClass} role="img" />
            </Tooltip>
          ) : null}
        </span>
      </span>
    );
  }

  return (
    <span className={cn(statusTextVariants({ status }), className)}>
      <span className="relative inline-flex size-4 shrink-0 items-center justify-center">
        <Glyph aria-hidden="true" className="shrink-0" size={13} />
        {marker ? (
          <Tooltip content={LIVE_MARKER_HINT}>
            <span aria-label="Live version on the site" className={liveMarkerClass} role="img" />
          </Tooltip>
        ) : null}
      </span>
      <span className="min-w-0 truncate">
        {status === "queued_to_publish" ? (
          <>
            <span className="lg:hidden">Queued<span className="sr-only"> to publish</span></span>
            <span className="hidden lg:inline">{statusLabels[status]}</span>
          </>
        ) : statusLabels[status]}
      </span>
    </span>
  );
}

/** Kept for existing call sites; renders the shared badge. */
export const StatusPill = StatusBadge;
