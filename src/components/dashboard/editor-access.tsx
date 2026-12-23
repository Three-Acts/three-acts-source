import type { EditorAccess } from "../../cms/agency-client";
import type { ClientWorkspace } from "../../cms/resolve-backend";
import { cn } from "../../lib/class-names";
import { Checkbox } from "../atoms";

export type AccessOptions = Pick<ClientWorkspace, "sites" | "projects" | "archivedSites">;

const rowClass = "flex min-h-10 items-center gap-2.5 border-t border-cms-line px-3 py-2";
const choiceClass = cn(rowClass, "cursor-pointer transition-colors hover:bg-cms-raised");

/**
 * Rows that fill the dialog from edge to edge. Only an explicit workspace
 * selection grants access to unrelated future sites.
 */
export function EditorAccessPicker({ held, options, value, onChange, disabled, error }: {
  /** What the person has now. Archived sites can be kept or removed, never newly granted. */
  held?: EditorAccess | null;
  options: AccessOptions;
  value: EditorAccess | null;
  onChange: (access: EditorAccess | null) => void;
  disabled: boolean;
  error?: string;
}) {
  const projects = options.projects?.filter(p => !p.legacy) ?? [];
  const groups = [
    { kind: "projects", label: "Projects, including their future sites", items: projects },
    { kind: "sites", label: projects.length ? "Sites" : undefined, items: options.sites.map(s => ({ key: s.slug, name: s.name })) },
    {
      kind: "sites", label: "Archived. Access can’t be added back once removed.",
      items: options.archivedSites?.filter(s => held?.sites.includes(s.slug)).map(s => ({ key: s.slug, name: s.name })) ?? []
    }
  ] as const;
  const nothingChosen = value && !value.projects.length && !value.sites.length;

  return (
    <fieldset className="m-0 min-w-0 border-0 p-0 text-ui" disabled={disabled}>
      <legend className="sr-only">Site access</legend>
      <label className={cn(choiceClass, "border-t-0")}>
        <Checkbox checked={!value} disabled={disabled}
          onChange={checked => onChange(checked ? null : { projects: [], sites: [] })} />
        <span>Entire workspace, including future sites</span>
      </label>
      {value && groups.map(({ kind, label, items }, index) => items.length ? (
        <div aria-label={label} className="contents" key={index} role="group">
          {label ? <p className={cn(rowClass, "m-0 text-cms-muted")}>{label}</p> : null}
          {items.map(({ key, name }) => (
            <label key={key} className={choiceClass}>
              <Checkbox checked={value[kind].includes(key)} disabled={disabled}
                onChange={checked => onChange({ ...value, [kind]: checked
                  ? [...value[kind], key] : value[kind].filter(k => k !== key) })} />
              <span className="min-w-0 flex-1 truncate">{name}</span>
              <span className="truncate text-cms-subtle">{key}</span>
            </label>
          ))}
        </div>
      ) : null)}
      {error ? <p className={cn(rowClass, "m-0 text-cms-danger")} role="alert">{error}</p>
        : nothingChosen ? <p className={cn(rowClass, "m-0 text-cms-muted")}>Choose at least one.</p> : null}
    </fieldset>
  );
}
