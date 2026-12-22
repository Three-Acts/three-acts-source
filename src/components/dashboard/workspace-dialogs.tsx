import type { AgencyClient, SiteAvailability, SiteInput } from "../../cms/agency-client";
import type { ClientWorkspace } from "../../cms/resolve-backend";
import { useEffect, useId, useState, type FormEvent } from "react";
import { slugify } from "@three-acts/authoring/agency";
import type { SiteFeature } from "@three-acts/sdk";
import { Button, FormField, Input, Modal, Select } from "../atoms";
import { CapabilityOptions } from "./capability-options";
import { chosenFeatures, type CapabilityChoice } from "./capability-rules";
import { DialogFooter, DialogForm } from "./dialog-form";
import { serviceMessage } from "./action-toasts";
import { duplicateSiteCopy } from "./site-text";
import { useDialogForm } from "./use-dialog-form";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_HINT = "Use lowercase letters, numbers and hyphens.";
const NAME_FIELDS = ["name"] as const;
const CREATION_FIELDS = ["name", "slug"] as const;
const SITE_FIELDS = [...CREATION_FIELDS, "siteUrl", "projectKey"] as const;

const names = {
  workspace: {
    name: "Workspace name",
    nameExample: "e.g. Harbour & Co",
    key: "Workspace address",
    keyExample: "workspace-address",
    keyDescription: "Lowercase letters, numbers and hyphens. Used in links to this workspace.",
    taken: (slug: string) => `Another workspace already uses ${slug}. Choose a different address.`
  },
  project: {
    name: "Project name",
    nameExample: "e.g. Online store",
    key: "Project key",
    keyExample: "online-store",
    keyDescription: "Lowercase letters, numbers and hyphens. The key stays the same if you rename the project.",
    taken: (slug: string) => `This workspace already has a project with the key ${slug}. Choose a different key.`
  }
};

type NamedEntity = keyof typeof names;
const nameLabels = { workspace: names.workspace.name, project: names.project.name, site: "Site name" };

type NewNamedDialogProps = {
  create: (input: { name: string; slug: string }) => Promise<void>;
  onClose: () => void;
  onFailure: (name: string, retry: () => void) => void;
  open: boolean;
};

/** Name a new client workspace; its address follows the name until edited. */
export function NewWorkspaceDialog(props: NewNamedDialogProps) {
  return <NewNamedDialog {...props} entity="workspace" />;
}

export function NewProjectDialog(props: NewNamedDialogProps) {
  return <NewNamedDialog {...props} entity="project" />;
}

function NewNamedDialog({ create, entity, onClose, onFailure, open }: NewNamedDialogProps & { entity: NamedEntity }) {
  const labels = names[entity];
  const formId = useId();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const form = useDialogForm({
    fields: CREATION_FIELDS,
    submit: () => create({ name: name.trim(), slug }),
    onDone: () => onClose(),
    onFailure: (_error, retry) => onFailure(name.trim(), retry),
    fieldMessage: (refusal) => refusal.code === "address_taken" ? labels.taken(slug) : refusal.message
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!SLUG.test(slug)) return form.setErrors({ slug: SLUG_HINT });
    void form.run();
  }

  return (
    <Modal bodyClassName="p-4" className="w-110" footer={<DialogFooter busy={form.busy} busyLabel="Creating…" canSubmit={Boolean(name.trim() && slug)} formId={formId} onCancel={onClose} submitLabel={`Create ${entity}`} />} onClose={onClose} open={open} title={`New ${entity}`}>
      <DialogForm busy={form.busy} busyLabel="Creating…" formId={formId} onSubmit={submit}>
        {entity === "project" && <p className="m-0 text-ui text-cms-muted">Group related sites together. You can drag existing sites into this project or create a new site in it.</p>}
        <FormField className="mb-0" error={form.errors.name} label={labels.name} required>
          <Input
            autoFocus
            disabled={form.busy}
            onChange={(event) => {
              setName(event.target.value);
              if (!slugEdited) setSlug(slugify(event.target.value));
              form.setErrors({});
            }}
            placeholder={labels.nameExample}
            required
            value={name}
          />
        </FormField>
        <FormField className="mb-0" description={form.errors.slug ? undefined : labels.keyDescription} error={form.errors.slug} label={labels.key} required>
          <Input
            disabled={form.busy}
            onChange={(event) => {
              setSlug(event.target.value.toLowerCase());
              setSlugEdited(true);
              form.setErrors({});
            }}
            placeholder={labels.keyExample}
            required
            value={slug}
          />
        </FormField>
      </DialogForm>
    </Modal>
  );
}

type RenameNamedDialogProps = {
  current: string;
  onClose: () => void;
  onFailure: (retry: () => void, error: unknown) => void;
  open: boolean;
  rename: (name: string) => Promise<void>;
};

/** A workspace's display name. Its address stays; that changes in Workspace settings. */
export function RenameWorkspaceDialog(props: RenameNamedDialogProps) {
  return <RenameNamedDialog {...props} entity="workspace" />;
}

export function RenameProjectDialog(props: RenameNamedDialogProps) {
  return <RenameNamedDialog {...props} entity="project" />;
}

/** A site's name in Source. Its address in links stays. */
export function RenameSiteDialog(props: RenameNamedDialogProps) {
  return <RenameNamedDialog {...props} entity="site" />;
}

function RenameNamedDialog({ current, entity, onClose, onFailure, open, rename }: RenameNamedDialogProps & { entity: keyof typeof nameLabels }) {
  const formId = useId();
  const [name, setName] = useState(current);
  const form = useDialogForm({ fields: NAME_FIELDS, submit: () => rename(name.trim()), onDone: () => onClose(), onFailure: (error, retry) => onFailure(retry, error) });
  const canSubmit = Boolean(name.trim()) && name.trim() !== current;

  return (
    <Modal bodyClassName="p-4" className="w-110" footer={<DialogFooter busy={form.busy} busyLabel="Saving…" canSubmit={canSubmit} formId={formId} onCancel={onClose} submitLabel="Save" />} onClose={onClose} open={open} title={`Rename ${current}`}>
      <DialogForm busy={form.busy} busyLabel="Saving…" formId={formId} onSubmit={(event) => { event.preventDefault(); void form.run(); }}>
        <FormField className="mb-0" error={form.errors.name} label={nameLabels[entity]} required>
          <Input
            autoFocus
            disabled={form.busy}
            onChange={(event) => {
              setName(event.target.value);
              form.setErrors({});
            }}
            // Renaming usually means replacing: start with the old name selected.
            onFocus={(event) => event.currentTarget.select()}
            required
            value={name}
          />
        </FormField>
      </DialogForm>
    </Modal>
  );
}

type ProjectChoice = { key: string; name: string; legacy: boolean };

type NewSiteDialogProps = {
  agencyAdmin: boolean;
  availability?: AgencyClient["availability"];
  /** `features` is `null` for the platform defaults. A copy takes them from its source instead. */
  create: (input: SiteInput, features: readonly SiteFeature[] | null) => Promise<void>;
  initialProjectKey?: string;
  projects?: readonly ProjectChoice[];
  /** Copy this site's setup into the new one, in the same project. */
  source?: { name: string; projectKey?: string };
  onClose: () => void;
  onFailure: (name: string, error: unknown, retry: () => void) => void;
  open: boolean;
  workspace: Pick<ClientWorkspace, "name" | "slug" | "setup"> & { key?: string };
};

/** Add a site to a client workspace. A site without a website yet reads “CMS only”. */
export function NewSiteDialog({ agencyAdmin, availability, create, initialProjectKey, onClose, onFailure, open, projects, source, workspace }: NewSiteDialogProps) {
  const formId = useId();
  const [name, setName] = useState(source ? `${source.name} copy` : "");
  const [slug, setSlug] = useState(() => slugify(name));
  const [slugEdited, setSlugEdited] = useState(false);
  const [siteUrl, setSiteUrl] = useState("");
  const [capabilities, setCapabilities] = useState<CapabilityChoice>({ defaults: false, own: [] });
  const [project, setProject] = useState(source?.projectKey ?? initialProjectKey ?? "");
  const projectOptions = (projects ?? []).filter(({ legacy }) => !legacy).map(({ key, name }) => ({ label: name, value: key }));
  const projectKey = projectOptions.some(({ value }) => value === project) ? project : undefined;
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState<{ key: string; result?: SiteAvailability; problem?: string }>();
  const managed = Boolean(workspace.setup);
  const valid = SLUG.test(slug) && slug.length <= 48;
  const key = JSON.stringify([workspace.key, slug, projectKey, attempt]);
  const check = checked?.key === key ? checked : undefined;
  const result = check?.result;
  useEffect(() => {
    if (!open || !managed || !valid || !workspace.key || !availability) return;
    const workspaceKey = workspace.key;
    let current = true;
    const timer = setTimeout(() => {
      availability(workspaceKey, slug, projectKey).then(
        result => { if (current) setChecked({ key, result }); },
        error => { if (current) setChecked({ key, problem: serviceMessage(error) }); }
      );
    }, 400);
    return () => { current = false; clearTimeout(timer); };
  }, [open, managed, valid, workspace.key, availability, key, slug, projectKey]);
  const website = siteUrl.trim() && siteUrl.trim() !== "https://" ? siteUrl.trim() : undefined;
  const form = useDialogForm({
    fields: SITE_FIELDS,
    submit: () => create({
      name: name.trim(),
      slug,
      ...(managed && result ? { confirm: true, visibility: result.visibility } : website ? { siteUrl: website } : {}),
      ...(projectKey ? { projectKey } : {})
    }, chosenFeatures(capabilities)),
    onDone: () => onClose(),
    onFailure: (error, retry) => onFailure(name.trim(), error, retry)
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!SLUG.test(slug)) return form.setErrors({ slug: SLUG_HINT });
    if (managed && !result?.available) return;
    if (website && !/^https:\/\/[^\s/]+\.[^\s/]+\/?$/.test(website) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(website)) {
      return form.setErrors({ siteUrl: "Enter the full address, starting with https://" });
    }
    void form.run();
  }

  return (
    <Modal bodyClassName="p-0" className="w-110" footer={<DialogFooter busy={form.busy} busyLabel="Creating…" canSubmit={Boolean(name.trim() && slug && (!managed || result?.available))} formId={formId} onCancel={onClose} submitLabel={source ? "Duplicate site" : managed ? "Create site and repo" : "Create site"} />} onClose={onClose} open={open} title={source ? `Duplicate ${source.name}` : `New site in ${workspace.name}`}>
      <DialogForm busy={form.busy} busyLabel="Creating…" className="flex flex-col" formId={formId} onSubmit={submit}>
        <div className="flex flex-col gap-4 p-4">
          {source ? <p className="m-0 text-ui text-cms-muted">{duplicateSiteCopy(source.name)}</p> : projectOptions.length ? (
            <FormField className="mb-0" error={form.errors.projectKey} label="Project">
              <Select
                disabled={form.busy}
                onValueChange={(value) => {
                  setProject(value);
                  form.setErrors({});
                }}
                options={[{ label: "No project", value: "" }, ...projectOptions]}
                value={projectKey ?? ""}
              />
            </FormField>
          ) : null}
          <FormField className="mb-0" error={form.errors.name} label="Site name" required>
            <Input
              autoFocus
              disabled={form.busy}
              onChange={(event) => {
                setName(event.target.value);
                if (!slugEdited) setSlug(slugify(event.target.value));
                form.setErrors({});
              }}
              onFocus={(event) => source && event.currentTarget.select()}
              placeholder="e.g. Spring launch"
              required
              value={name}
            />
          </FormField>
          <FormField className="mb-0" description={form.errors.slug ? undefined : `Used in CMS links, like /workspaces/${workspace.slug}/${slug || "spring-launch"}.`} error={form.errors.slug} label="Site address" required>
            <Input
              disabled={form.busy}
              onChange={(event) => {
                setSlug(event.target.value.toLowerCase());
                setSlugEdited(true);
                form.setErrors({});
              }}
              placeholder="site-address"
              required
              value={slug}
            />
          </FormField>
          {managed ? (
            <div aria-live="polite" className="flex min-w-0 flex-col gap-1.5 rounded-cms-lg border border-cms-line-strong px-3 py-2.5 text-ui text-cms-subtle [overflow-wrap:anywhere]">
              {form.busy ? <span>Connecting GitHub, Vercel and website storage…</span>
                : !valid ? <span>{slug ? "Use up to 48 lowercase letters, numbers and single hyphens." : "Enter a site name to check availability."}</span>
                : !check ? <span>Checking website availability…</span>
                : !result ? (
                  <div className="flex items-center justify-between gap-2">
                    <span>{check.problem ?? "Couldn’t check this address."}</span>
                    <Button onClick={() => setAttempt(n => n + 1)} type="button">Try again</Button>
                  </div>
                ) : !result.available ? (
                  <>
                    <span className="text-cms-text">Already in use on {[
                      !result.checks.source && "Source", !result.checks.github && "GitHub",
                      !result.checks.vercel && "Vercel", !result.checks.domain && "vercel.app",
                      result.checks.storage === false && "Cloudflare R2"
                    ].filter(Boolean).join(", ")}.</span>
                    {result.alternative ? <Button className="max-w-full self-start" type="button" onClick={() => {
                      setSlug(result.alternative!);
                      setSlugEdited(true);
                      form.setErrors({});
                    }}>Use {result.alternative}</Button> : <span>Try another address. Your site name can stay the same.</span>}
                  </>
                ) : (
                  <>
                    <span className="font-medium text-cms-text">Available · {result.visibility === "public" ? "Public" : "Private"} GitHub repository</span>
                    <span>{result.org}/{slug}</span>
                    <span>Website · {slug}.vercel.app</span>
                    <span>Staging · {slug}-staging.vercel.app</span>
                    {result.bucket && <span>Cloudflare R2 bucket · {result.bucket}</span>}
                    {result.visibility === "public" ? <span>Anyone can see the code and commit history.</span> : null}
                  </>
                )}
            </div>
          ) : source ? null : <FormField className="mb-0" description={form.errors.siteUrl ? undefined : "Leave empty if the site isn’t live yet. Its card then reads “CMS only”."} error={form.errors.siteUrl} label="Website address">
            <Input
              disabled={form.busy}
              inputMode="url"
              onChange={(event) => {
                setSiteUrl(event.target.value);
                form.setErrors({});
              }}
              placeholder="https://"
              type="url"
              value={siteUrl}
            />
          </FormField>}
        </div>
        {source ? null : <CapabilityOptions agencyAdmin={agencyAdmin} busy={form.busy} choice={capabilities} onChange={setCapabilities} />}
      </DialogForm>
    </Modal>
  );
}
