import type { EditorAccess } from "../../cms/agency-client";
import type { ClientWorkspace } from "../../cms/resolve-backend";
import { Checkbox } from "../atoms";

export type AccessOptions = Pick<ClientWorkspace, "sites" | "projects" | "archivedSites">;

/** Only an explicit workspace selection grants access to unrelated future sites. */
export function EditorAccessPicker({ held, options, value, onChange, disabled, error }: {
  /** What the person has now. Archived sites can be kept or removed, never newly granted. */
  held?: EditorAccess | null;
  options: AccessOptions;
  value: EditorAccess | null;
  onChange: (access: EditorAccess | null) => void;
  disabled: boolean;
  error?: string;
}) {
  const groups = [
    { kind: "projects", label: "Projects · includes future sites", items: options.projects?.filter(p => !p.legacy) ?? [] },
    { kind: "sites", label: "Individual sites", items: options.sites.map(s => ({ key: s.slug, name: s.name })) },
    {
      kind: "sites", label: "Archived sites · access returns if restored, but can’t be added back once removed",
      items: options.archivedSites?.filter(s => held?.sites.includes(s.slug)).map(s => ({ key: s.slug, name: s.name })) ?? []
    }
  ] as const;

  return (
    <fieldset className="m-0 min-w-0 border-0 p-0 text-ui" disabled={disabled}>
      <legend className="mb-1.5 font-medium text-cms-text">Editor access</legend>
      <div className="max-h-60 overflow-auto rounded-[6px] border border-cms-line-strong">
        <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-cms-raised">
          <Checkbox checked={!value} disabled={disabled}
            onChange={checked => onChange(checked ? null : { projects: [], sites: [] })} />
          <span>Entire workspace, including future sites</span>
        </label>
        {value && groups.map(({ kind, label, items }) => items.length ? (
          <div className="border-t border-cms-line py-1" key={label}>
            <p className="m-0 px-3 py-1 text-cms-muted">{label}</p>
            {items.map(({ key, name }) => (
              <label key={key} className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 hover:bg-cms-raised">
                <Checkbox checked={value[kind].includes(key)} disabled={disabled}
                  onChange={checked => onChange({ ...value, [kind]: checked
                    ? [...value[kind], key] : value[kind].filter(k => k !== key) })} />
                <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
                <span className="truncate text-cms-subtle">{key}</span>
              </label>
            ))}
          </div>
        ) : null)}
      </div>
      {error ? <p className="mb-0 mt-1.5 text-cms-danger" role="alert">{error}</p> : value ? (
        <p className="mb-0 mt-1.5 text-cms-muted">Select at least one project or site.</p>
      ) : null}
    </fieldset>
  );
}
