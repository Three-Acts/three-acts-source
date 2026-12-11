import type { CmsField } from "../../cms/types";

export type EditorFieldGroup = { title: string; fields: CmsField[] };

const MEDIA_TYPES = new Set(["asset", "image", "image-gallery", "video", "file"]);
const PUBLISHING_KEYS = new Set(["author", "category", "tags", "publishedAt", "readingTime", "featured", "sortOrder"]);
const TASK_TITLES = ["Content", "Media", "Publishing", "Search and sharing"];

function taskTitle(field: CmsField): string {
  if (/^(seo|meta|og|search|canonical|schema)/.test(field.key)) return TASK_TITLES[3];
  if (MEDIA_TYPES.has(field.type)) return TASK_TITLES[1];
  return PUBLISHING_KEYS.has(field.key) ? TASK_TITLES[2] : TASK_TITLES[0];
}

/**
 * Group by the task a field serves while keeping registry order in each group.
 * A collection that names `editorSection`s gets those sections in order of
 * first appearance, editable or not; its other fields join a task group.
 */
export function groupEditorFields(fields: CmsField[], editable: boolean): EditorFieldGroup[] {
  if (fields.some((field) => field.editorSection)) {
    const groups = new Map<string, CmsField[]>();
    for (const field of fields) {
      const title = field.editorSection ?? (editable ? taskTitle(field) : "Details");
      groups.set(title, [...(groups.get(title) ?? []), field]);
    }
    return [...groups].map(([title, grouped]) => ({ title, fields: grouped }));
  }

  if (!editable) return fields.length ? [{ title: "Details", fields }] : [];

  const groups: EditorFieldGroup[] = TASK_TITLES.map((title) => ({ title, fields: [] }));
  for (const field of fields) groups[TASK_TITLES.indexOf(taskTitle(field))].fields.push(field);
  return groups.filter((group) => group.fields.length > 0);
}
