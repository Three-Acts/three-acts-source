import type { SchemaCollection } from "../../cms/site-schema";
import type { CmsField } from "../../cms/types";
import { EditorSection } from "../editor/editor-section";
import { FieldControl } from "../editor/field-control";
import { FieldLabel } from "../editor/field-label";
import { groupEditorFields } from "../editor/field-groups";
import { previewCollection } from "./collection-draft";

const nothing = () => {};

/** A link that has nowhere to go yet shows an empty picker; its label keeps the right icon. */
function control(field: CmsField): CmsField {
  if (field.type !== "reference" || field.collectionId) return field;
  const { key, label, helpText, required } = field;
  return { key, label, helpText, required, type: "select", options: [] };
}

/** The item editor someone will fill in, drawn from the fields as they are now. `uids` keeps each control in place while its name changes. */
export function ItemPreview({ saved, uids }: { saved: SchemaCollection; uids: string[] }) {
  const rows = new Map(saved.fields.map(({ key }, index) => [key, uids[index]]));
  return groupEditorFields(previewCollection(saved).fields, true).map(({ fields, title }) => (
    <EditorSection className="px-3" key={title} level={3} title={title}>
      {fields.map((field) => (
        <FieldControl
          field={control(field)}
          key={rows.get(field.key) ?? field.key}
          label={<FieldLabel field={field} />}
          onAssetUpload={nothing}
          onGalleryItemUpload={nothing}
          onGalleryUpload={nothing}
          onUpdateValue={nothing}
          recordId="preview"
          sample
          uploadingField={null}
          value=""
        />
      ))}
    </EditorSection>
  ));
}
