import type { FieldDraft } from "../../lib/field-drafts";
import type { FieldTypeIconName } from "../editor/field-type-icon";

/** One type someone can pick for a field or a question. */
export type FieldTypeOption = { value: FieldDraft["type"]; label: string; icon: FieldTypeIconName };
