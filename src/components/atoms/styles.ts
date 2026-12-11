import { cn, cv } from "../../lib/class-names";

// The CMS design system in one file: shared class fragments and cv variants that
// every atom composes from. Colors, type sizes, radii, and shadows are tokens in
// src/theme.css — nothing here hard-codes a value.

/**
 * One focus treatment for every interactive surface. The offset keeps the ring
 * visible on filled controls, including the accent primary button.
 *
 * `outline-solid` is required: Tailwind v4's `outline-hidden`/`outline-none` set
 * `--tw-outline-style: none`, which silently suppresses a later `outline-2`.
 */
export const focusRing =
  "outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-cms-accent";

/**
 * The focus ring for full-width rows inside a scroll viewport (table rows,
 * record and page lists): drawn inset, so the viewport and sticky headers
 * never clip it. `outline-none` rather than `outline-hidden` at rest, so
 * forced-colors mode doesn't outline every row; focus still shows there.
 */
export const insetFocusRing =
  "outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-cms-accent";

/**
 * Forced-colors mode flattens the fill and weight that mark the current
 * location (sidebar collection, workspace tab), so it opts out there and
 * paints in the system Highlight pair. Apply with the active state only.
 */
export const forcedCurrentClass = "forced-colors:forced-color-adjust-none forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]";

/**
 * The accent bar that marks a list's current row. Forced-colors mode drops
 * backgrounds, so the bar opts out and paints in the system Highlight colour.
 */
export const currentRowBarClass =
  "before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-cms-accent before:forced-color-adjust-none forced-colors:before:bg-[Highlight]";

/**
 * Same ring as `focusRing`, for a `<label>` standing in for a button around a
 * visually hidden file input (`sr-only`): the input is what receives focus,
 * not the label, so the ring keys off `:has(:focus-visible)` instead.
 */
export const fileLabelFocusRing =
  "outline-hidden has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-solid has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cms-accent";

/**
 * Marks a composite control's outer frame (tag input, code editor) so an
 * invalid `FormField` can draw its danger border, as inputs do on their own.
 */
export const controlFrameClass = "cms-control-frame";

/** Raised bevel for controls that sit above a panel (buttons, steppers). */
export const controlShadow = "shadow-cms-control";

/** Recessed well for controls you type into (inputs, textareas, select triggers). */
export const wellShadow = "shadow-cms-well";

/** Floating surface shared by every Base UI popup (select, menu, tooltip, dialog, toast). */
export const popupSurfaceClass = "rounded-cms-lg border border-cms-line-strong bg-cms-surface text-cms-text shadow-cms-popup outline-none";

/** The surface plus the shared 150ms opacity + scale enter/exit (`.cms-popup-motion` in styles.css). */
export const popupClass = `cms-popup-motion ${popupSurfaceClass}`;

/** Uppercase eyebrow used for collection groups and table headers. */
export const eyebrowClass = "text-ui font-medium uppercase tracking-label text-cms-text";

/**
 * Column header row: 32px, uppercase eyebrow label. Shared by the record
 * table's header and the record list pane's single-column header so both
 * bands align pixel-for-pixel when a record is opened and the table
 * "collapses" to its first column.
 */
export const columnHeaderClass = cn("h-8 items-center border-b border-cms-line-strong", eyebrowClass);

/** Selectable row: sidebar collections, table rows, record list entries. 32px on the 4px grid. */
export const rowClass = "h-8 w-full items-center border-b border-cms-line text-left text-ui text-cms-text transition-colors hover:bg-cms-raised";

export type ButtonVariant = "normal" | "primary" | "danger" | "danger-subtle" | "ghost";
export type ButtonSize = "sm" | "md";

/**
 * One disabled look for every filled button, whatever its variant: a flat
 * surface with quiet text. A Save with nothing to save then reads the same in
 * Site settings (normal) as in the Redirect editor (primary), instead of a
 * dimmed accent that still looks half-actionable. Keyed on both the native
 * attribute and Base UI's `data-disabled` (set by `focusableWhenDisabled`).
 */
const filledDisabled = [
  "disabled:bg-cms-surface disabled:text-cms-subtle disabled:shadow-none",
  "data-disabled:bg-cms-surface data-disabled:text-cms-subtle data-disabled:shadow-none"
];

export const buttonVariants = cv({
  base: [
    "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-cms font-medium leading-none transition-colors pointer-coarse:min-h-10 pointer-coarse:min-w-10",
    "disabled:cursor-not-allowed data-disabled:cursor-not-allowed",
    focusRing
  ],
  // A trigger whose menu or popover is open shows its pressed state (Figma State=Pressed). Keyed on
  // aria-expanded, which menu and popover triggers set and tooltip triggers do not.
  variants: {
    variant: {
      // Raised, so a normal button still reads on a surface-filled card; hover lifts one step further.
      normal: [`bg-cms-raised text-cms-text hover:bg-cms-elevated aria-expanded:bg-cms-elevated ${controlShadow}`, ...filledDisabled],
      // The signature: light text on the accent. The accent means "you can act here".
      primary: [`bg-cms-accent text-cms-accent-ink hover:bg-cms-accent-hover active:bg-cms-accent-press aria-expanded:bg-cms-accent-press ${controlShadow}`, ...filledDisabled],
      // A deeper red than the coral `text-cms-danger`, so white text clears AA (see theme.css).
      danger: [`bg-cms-danger-fill text-cms-accent-ink hover:bg-cms-danger-fill-hover active:bg-cms-danger-fill-press aria-expanded:bg-cms-danger-fill-press ${controlShadow}`, ...filledDisabled],
      // Quiet destructive action: looks like a normal button until hovered or pressed, then turns
      // red. For deletes that already confirm, where a resting red button would pull focus.
      "danger-subtle": [`bg-cms-raised text-cms-text hover:bg-cms-danger-fill hover:text-cms-accent-ink active:bg-cms-danger-fill-press active:text-cms-accent-ink ${controlShadow}`, ...filledDisabled],
      ghost: ["bg-transparent text-cms-muted hover:bg-cms-raised hover:text-cms-text aria-expanded:bg-cms-raised aria-expanded:text-cms-text disabled:bg-transparent disabled:text-cms-subtle data-disabled:bg-transparent data-disabled:text-cms-subtle"]
    },
    size: {
      // Exact heights from the control tokens (theme.css). Every button in the
      // frames is sm (28), the height of a text input; md (32) matches a select.
      sm: ["h-control-sm px-2 text-ui"],
      md: ["h-control px-2.5 text-ui"]
    }
  },
  defaultVariants: { variant: "normal", size: "sm" }
});

/**
 * Square icon-only buttons. `bare` sits flat in chrome; `raised` is bevelled
 * like a button. `sm` (28px) is the frames' size, beside buttons and text
 * inputs; `md` (32px) beside selects.
 */
export const iconButtonVariants = cv({
  base: ["grid shrink-0 place-items-center rounded-cms transition-colors pointer-coarse:size-10 disabled:cursor-not-allowed disabled:opacity-50", focusRing],
  variants: {
    tone: {
      bare: ["text-cms-muted hover:bg-cms-raised hover:text-cms-text"],
      raised: [`bg-cms-raised text-cms-text hover:bg-cms-elevated ${controlShadow}`]
    },
    size: {
      sm: ["size-control-sm"],
      md: ["size-control"]
    }
  },
  defaultVariants: { tone: "bare", size: "sm" }
});

/**
 * Dense field control with the shared 11.5px body scale. At least one compact
 * control tall (`min-h-control-sm`); text inputs fix it at exactly that,
 * select triggers and pickers at `h-control`, and multi-line fields
 * (textarea, tags) grow.
 */
export const inputVariants = cv({
  base: [
    "min-h-control-sm w-full rounded-cms border border-cms-line-strong bg-cms-surface px-2 py-1 text-field text-cms-text",
    "placeholder:text-cms-subtle",
    `${wellShadow} transition-colors`,
    "outline-cms-accent/20",
    // Inputs ring on their own edge rather than outside it, so dense rows stay aligned.
    "outline-hidden focus-visible:border-cms-accent focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-offset-0",
    // An invalid control is marked on its own edge too, not only by the message under it.
    // Base UI sets data-invalid inside an invalid Field; aria-invalid covers plain controls.
    // Input State=Invalid keeps its 3px danger ring at rest, not only on focus.
    "data-invalid:border-cms-danger data-invalid:outline-3 data-invalid:outline-solid data-invalid:outline-offset-0 data-invalid:outline-cms-danger/25",
    "aria-invalid:border-cms-danger aria-invalid:outline-3 aria-invalid:outline-solid aria-invalid:outline-offset-0 aria-invalid:outline-cms-danger/25",
    "data-disabled:cursor-not-allowed data-disabled:opacity-50"
  ],
  variants: {
    tone: {
      editable: [],
      // Read-only mirrors of a value: same footprint, no affordance.
      display: ["flex items-center text-cms-muted"]
    }
  },
  defaultVariants: { tone: "editable" }
});

/**
 * The field's frame when the text sits beside adornments inside one border:
 * a search glyph, the link control's type menu and new-tab toggle. The frame
 * takes the input's focus ring (keyed off the inner `<input>`, so a button
 * inside keeps its own ring) and its invalid border; the inner input is bare.
 */
export const inputFrameClass = cn(
  "relative flex h-control-sm w-full min-w-0 items-center gap-1.5 rounded-cms border border-cms-line-strong bg-cms-surface px-2 text-field text-cms-text",
  `${wellShadow} transition-colors`,
  // The ring follows the text input or a bare picker trigger (`data-frame-focus`), never an adornment button.
  "outline-cms-accent/20 outline-hidden has-[:is(input,[data-frame-focus]):focus-visible]:border-cms-accent has-[:is(input,[data-frame-focus]):focus-visible]:outline-3 has-[:is(input,[data-frame-focus]):focus-visible]:outline-solid has-[:is(input,[data-frame-focus]):focus-visible]:outline-offset-0",
  "data-invalid:border-cms-danger data-invalid:outline-3 data-invalid:outline-solid data-invalid:outline-offset-0 data-invalid:outline-cms-danger/25",
  "has-[input[data-invalid]]:border-cms-danger has-[input[data-invalid]]:outline-3 has-[input[data-invalid]]:outline-solid has-[input[data-invalid]]:outline-offset-0 has-[input[data-invalid]]:outline-cms-danger/25",
  "has-[input[aria-invalid=true]]:border-cms-danger has-[input[aria-invalid=true]]:outline-3 has-[input[aria-invalid=true]]:outline-solid has-[input[aria-invalid=true]]:outline-offset-0 has-[input[aria-invalid=true]]:outline-cms-danger/25"
);

/** The bare `<input>` inside `inputFrameClass`: no border, fill, or ring of its own. */
export const frameInputClass = "min-h-6.5 min-w-0 flex-1 self-stretch bg-transparent py-1 text-field text-cms-text outline-none placeholder:text-cms-subtle data-disabled:cursor-not-allowed data-disabled:opacity-50";

/** Square adornment button inside `inputFrameClass` (link type, new tab): flush with the frame, inset ring. */
export const frameButtonClass = cn(
  "flex shrink-0 items-center justify-center gap-0.5 self-stretch text-cms-muted transition-colors hover:bg-cms-raised hover:text-cms-text aria-expanded:bg-cms-raised aria-expanded:text-cms-text disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-w-10",
  insetFocusRing
);

/** Publish-status colour, shared by `StatusBadge`, `StatusGlyph` and the page list. */
export const statusTextVariants = cv({
  base: ["inline-flex min-w-0 max-w-full items-center gap-1.5 text-ui"],
  variants: {
    status: {
      published: ["text-cms-success"],
      draft: ["text-cms-draft"],
      not_published: ["text-cms-muted"],
      queued_to_publish: ["text-cms-pending"]
    }
  }
});

/** Colour for a tone-keyed state badge; mirrors the publish-status hues. */
export const toneTextVariants = cv({
  base: ["inline-flex min-w-0 max-w-full items-center gap-1.5 text-ui"],
  variants: {
    tone: {
      success: ["text-cms-success"],
      pending: ["text-cms-pending"],
      attention: ["text-cms-draft"],
      danger: ["text-cms-danger"],
      neutral: ["text-cms-muted"]
    }
  }
});

/** SegmentedControl's pressed item: raised, with the same top highlight and drop shadow as a raised button. */
export const segmentActiveClass = "bg-cms-raised text-cms-text shadow-[inset_0_0.5px_0.5px_rgba(255,255,255,0.1),0_0.5px_0.5px_rgba(0,0,0,0.8)]";
/** An item: 24px, a quieter icon until hovered or pressed. Also for a trailing "…" trigger inside the well. */
export const segmentItemClass = cn("grid size-6 shrink-0 place-items-center rounded-cms-sm text-cms-muted transition-colors hover:text-cms-text", focusRing);
