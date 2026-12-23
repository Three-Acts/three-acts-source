/** Where focus goes inside a field, in order of preference. A changed field's label is a button too (`data-field-reset`), but never its control. */
const FIELD_FOCUS_ORDER = [
  // The place to type first (a rich-text body, not its toolbar), then a field, then any control (a picker).
  '[contenteditable="true"]',
  'input:not([type="hidden"]):not([tabindex="-1"]):not([aria-hidden="true"]), textarea, select',
  'button:not([tabindex="-1"]):not([data-field-reset]), [tabindex]:not([tabindex="-1"]):not([data-field-reset])'
];

/** The control an editor would use first in the field drawn by `fieldRoot`. */
export function fieldFocusTarget(fieldRoot: HTMLElement): HTMLElement | undefined {
  return FIELD_FOCUS_ORDER.map((selector) => fieldRoot.querySelector<HTMLElement>(selector)).find((control) => control !== null) ?? undefined;
}
