import type { CmsField } from "../../cms/types";
import { FieldTypeIcon } from "./field-type-icon";

/**
 * A CMS item's field label: the type icon, then the name. Goes in the `label`
 * of a `FieldControl`, inside its real `<label>` or `<legend>`, so the text
 * must stay exactly the field's name: controls take their name from it.
 */
export function FieldLabel({ field }: { field: CmsField }) {
  return <><FieldTypeIcon field={field} />{field.label}</>;
}
