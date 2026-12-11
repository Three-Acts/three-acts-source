import { CircleCheck, CircleDot, CircleMinus, CircleX, Clock, EyeOff, PencilLine, type LucideIcon } from "lucide-react";
import type { ListColumnTone, PublishStatus } from "../../cms/types";

/**
 * The one publish-status vocabulary every surface shares (table, record list,
 * editor header, page list, status filter). The labels are the product's own
 * terms; the descriptions say what each one means for the live site.
 */
export const statusLabels: Record<PublishStatus, string> = {
  published: "Published",
  draft: "Draft",
  queued_to_publish: "Queued to publish",
  not_published: "Unpublished"
};

/** Short form for narrow cells; the full label stays in the accessible name. */
export const statusShortLabels: Record<PublishStatus, string> = {
  ...statusLabels,
  queued_to_publish: "Queued"
};

export const statusDescriptions: Record<PublishStatus, string> = {
  published: "On the site and up to date",
  draft: "Edited, not yet queued; any live version stays on the site",
  queued_to_publish: "Goes live at the next site publish",
  not_published: "Not on the site"
};

/**
 * Shape as well as colour: check, pencil, clock and slashed eye stay distinct
 * without colour and in forced-colors mode, where fills and borders flatten.
 */
export const statusGlyphs: Record<PublishStatus, LucideIcon> = {
  published: CircleCheck,
  draft: PencilLine,
  queued_to_publish: Clock,
  not_published: EyeOff
};

export const LIVE_MARKER_HINT = "A published version is on the site. These changes aren't live until published.";

/**
 * A draft or queued record that still has a live snapshot is on the site
 * as its last published version. Published records are live by definition,
 * and unpublished ones have no snapshot, so neither gets the marker.
 */
export function showsLiveMarker(status: PublishStatus, hasLiveVersion: boolean | undefined): boolean {
  return Boolean(hasLiveVersion) && (status === "draft" || status === "queued_to_publish");
}

/** "Draft, live version on the site" — the full text behind a compact badge. */
export function statusSummary(status: PublishStatus, hasLiveVersion?: boolean): string {
  return showsLiveMarker(status, hasLiveVersion) ? `${statusLabels[status]}, live version on the site` : statusLabels[status];
}

/**
 * The same shape-and-colour language for states outside the publish
 * workflow (an order's fulfilment or payment status), keyed by tone.
 */
export const toneGlyphs: Record<ListColumnTone, LucideIcon> = {
  success: CircleCheck,
  pending: Clock,
  attention: CircleDot,
  danger: CircleX,
  neutral: CircleMinus
};
