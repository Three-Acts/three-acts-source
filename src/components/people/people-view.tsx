import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeftIcon, CheckCircleIcon, EnvelopeIcon, KeyIcon, PaperPlaneTiltIcon, ProhibitIcon, TrashIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { useCmsBackend } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import type { CmsPeopleAdapter, CmsRecordValue, SitePerson, SitePersonAction, SitePersonImport } from "../../cms/types";
import { exportRecords } from "../../lib/export-records";
import { formatDateTime } from "../../lib/format";
import { BareIconButton, Button, ConfirmDialog, DetailList, DetailRow, NavItem, ScrollArea, Section, StatusBadge, Tooltip, useToast } from "../atoms";
import { buttonVariants } from "../atoms/styles";
import * as Layout from "../editor/record-editor-layout";
import { SettingsHeader, type SettingsHeaderMoreItem } from "../editor/settings-header";
import * as SitePanel from "../site/site-panel";
import { peopleImport, peopleImportCollection } from "../import/area-imports";
import { RecordListPane } from "../workspace/record-list-pane";
import { RecordTable } from "../workspace/record-table";
import * as Toolbar from "../workspace/toolbar";
import { RecordResultCount, ViewOptions, type ViewOption } from "../workspace/record-filters";
import {
  countPeople,
  deletePeopleCopy,
  emailAction,
  PEOPLE_COLLECTION,
  peopleFilters,
  personStatusLabels,
  personStatusTones,
  signInLabels,
  sourceLabels,
  toPersonRecord,
  viewPeople,
  type PeopleFilter,
  type PeopleSort
} from "./people";

const ImportScreen = lazy(() => import("../import/import-screen").then((module) => ({ default: module.ImportScreen })));

const sortOptions: Array<ViewOption<PeopleSort>> = [
  { value: "signed-in-desc", label: "Last signed in" },
  { value: "name-asc", label: "Name A–Z" },
  { value: "joined-desc", label: "Newest accounts" }
];

const noop = () => {};

/**
 * The site's people: everyone with an account, by status. Editors can email
 * someone, send a password reset or a fresh invite, disable or enable an
 * account and delete it, but never see or set a password.
 */
export function PeopleView() {
  const { people: adapter } = useCmsBackend();
  if (!adapter) {
    return (
      <div className="grid flex-1 place-items-center p-8 text-center">
        <p className="m-0 text-ui text-cms-subtle">This site has no accounts to manage.</p>
      </div>
    );
  }
  return <People adapter={adapter} />;
}

function People({ adapter }: { adapter: CmsPeopleAdapter }) {
  const toast = useToast();
  const [people, setPeople] = useState<SitePerson[] | null>(null);
  const importExisting = useMemo(() => peopleImport.existingFrom(people ?? []), [people]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<PeopleFilter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<PeopleSort>("signed-in-desc");
  const [openId, setOpenId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [deleting, setDeleting] = useState<SitePerson[] | null>(null);
  const [focusId, setFocusId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    adapter.listPeople().then(
      (list) => {
        if (!cancelled) setPeople(list);
      },
      (error: unknown) => {
        if (!cancelled) setLoadError(describeCmsError(error));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [adapter, attempt]);
  const retry = () => {
    setLoadError(null);
    setAttempt((count) => count + 1);
  };

  const counts = useMemo(() => countPeople(people ?? []), [people]);
  const shown = useMemo(() => viewPeople(people ?? [], { filter, query, sort }), [filter, people, query, sort]);
  const rows = useMemo(() => shown.map(toPersonRecord), [shown]);
  const open = people?.find((person) => person.id === openId) ?? null;
  const title = peopleFilters.find(({ id }) => id === filter)?.label ?? "All people";
  const selectedPeople = selected ? shown.filter((person) => selected.has(person.id)) : [];

  const replace = (next: SitePerson) => setPeople((current) => current?.map((person) => (person.id === next.id ? next : person)) ?? current);
  // Retire the previous status notice when access changes again.
  const accessToast = useRef<{ id: string; personId: string } | null>(null);

  async function act(person: SitePerson, action: SitePersonAction) {
    const sends = action === "password-reset" || action === "invite";
    if (!sends && accessToast.current) toast.dismiss(accessToast.current.id);
    const pending = sends ? toast.push({ tone: "loading", title: action === "invite" ? "Sending an invite…" : "Sending a password reset…", description: person.email }) : null;
    setBusy(true);
    try {
      const result = await adapter.personAction(person.id, action);
      replace(result.person);
      const done = actionToast(result.person, action, result.delivery);
      if (pending) toast.update(pending, done);
      else {
        const id = toast.push({ ...done, duration: 6000 });
        accessToast.current = { id, personId: person.id };
      }
    } catch (error) {
      const failed = { tone: "error" as const, title: failedTitle(action, person), description: describeCmsError(error) };
      if (pending) toast.update(pending, failed);
      else toast.push(failed);
    } finally {
      setBusy(false);
    }
  }

  /** Adds the CSV's people as Invited; the toast offers to email them their invites. */
  async function importPeople(rows: Array<Record<string, CmsRecordValue>>) {
    const cell = (value: CmsRecordValue | undefined) => (typeof value === "string" ? value.trim() : "");
    const result = await adapter.importPeople(rows.map((row): SitePersonImport => ({
      name: cell(row.name),
      email: cell(row.email),
      ...(cell(row.phone) ? { phone: cell(row.phone) } : {}),
      ...(cell(row.joinedAt) ? { joinedAt: cell(row.joinedAt) } : {})
    })));
    setPeople((current) => [...result.people, ...(current ?? [])]);
    setIsImportOpen(false);
    const ids = result.people.map(({ id }) => id);
    const notice = peopleImport.notice(ids.length, result.skipped);
    const toastId = toast.push({
      tone: "success",
      ...notice,
      actions: ids.length ? [{ label: "Send invites", onClick: () => void sendInvites(toastId, ids) }] : undefined
    });
  }

  async function sendInvites(toastId: string, ids: string[]) {
    toast.update(toastId, { tone: "loading", title: ids.length === 1 ? "Sending an invite…" : `Sending ${ids.length} invites…` });
    try {
      const { sent, delivery } = await adapter.invitePeople(ids);
      toast.update(toastId, delivery === "none"
        ? { tone: "warning", title: "Email isn’t set up for this site", description: "No invites were sent. Ask whoever runs the site to connect an email provider." }
        : { tone: "success", title: sent === 1 ? "Sent 1 invite" : `Sent ${sent} invites`, description: "Each person gets a link to set up their account.", duration: 6000 });
    } catch (error) {
      toast.update(toastId, {
        tone: "error",
        title: "Couldn’t send the invites",
        description: describeCmsError(error),
        actions: [{ label: "Try again", onClick: () => void sendInvites(toastId, ids) }]
      });
    }
  }

  async function remove(targets: SitePerson[]) {
    setDeleting(null);
    setBusy(true);
    const results = await Promise.allSettled(targets.map((person) => adapter.deletePerson(person.id)));
    setBusy(false);
    const removed = new Set(targets.filter((_, index) => results[index].status === "fulfilled").map(({ id }) => id));
    if (accessToast.current && removed.has(accessToast.current.personId)) toast.dismiss(accessToast.current.id);
    // The row to land on afterwards: the next one still in view.
    const index = shown.findIndex((person) => removed.has(person.id));
    const neighbour = index < 0 ? undefined : (shown.slice(index).find((person) => !removed.has(person.id)) ?? shown.slice(0, index).reverse().find((person) => !removed.has(person.id)));
    setPeople((current) => current?.filter((person) => !removed.has(person.id)) ?? current);
    if (openId && removed.has(openId)) setOpenId(null);
    // Leave selection mode once everything chosen is gone; anything that failed stays selected to retry.
    setSelected((current) => {
      if (!current) return current;
      const remaining = new Set([...current].filter((id) => !removed.has(id)));
      return remaining.size > 0 ? remaining : null;
    });
    setFocusId(neighbour?.id);
    const failed = targets.length - removed.size;
    if (failed === 0) {
      toast.push({ tone: "success", title: targets.length === 1 ? `Deleted “${targets[0].name}”` : `Deleted ${targets.length} accounts` });
    } else {
      const reason = results.find((result): result is PromiseRejectedResult => result.status === "rejected")?.reason;
      toast.push({
        tone: "error",
        title: failed === targets.length ? (targets.length === 1 ? `Couldn’t delete “${targets[0].name}”` : `Couldn’t delete ${failed} accounts`) : `Deleted ${removed.size}, couldn’t delete ${failed}`,
        description: describeCmsError(reason)
      });
    }
  }

  const exportView = (list: SitePerson[]) => {
    const fileName = exportRecords(PEOPLE_COLLECTION, list.map(toPersonRecord));
    toast.push({ tone: "success", title: `Exported ${list.length} ${list.length === 1 ? "person" : "people"}`, description: `${fileName} is in your downloads.` });
  };

  const close = () => {
    setFocusId(openId ?? undefined);
    setOpenId(null);
  };

  let body: ReactNode;
  if (loadError) {
    body = (
      <div className="grid flex-1 place-items-center p-8 text-center">
        <div className="grid justify-items-center gap-2">
          <p className="m-0 text-ui font-medium text-cms-text">Couldn’t load people</p>
          <p className="m-0 max-w-90 text-ui text-cms-subtle">{loadError}</p>
          <Button onClick={retry}>Try again</Button>
        </div>
      </div>
    );
  } else {
    body = (
      <RecordTable
        collection={PEOPLE_COLLECTION}
        empty={{
          icon: "users-three",
          title: filter === "all" ? "No people yet" : `No ${title.toLowerCase()} people`,
          description: filter === "all" ? "People appear here when they sign up on the site, or when you invite or import them." : "Nobody has this status right now."
        }}
        focusRecordId={focusId}
        hasSearch={query.trim().length > 0}
        isLoading={people === null}
        onResetView={() => setQuery("")}
        onSelectRecord={(id) => {
          setFocusId(undefined);
          setOpenId(id);
        }}
        onToggleSelectAll={(all) => setSelected(all ? new Set(shown.map(({ id }) => id)) : new Set())}
        onToggleSelected={(id) =>
          setSelected((current) => {
            const next = new Set(current ?? []);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
          })
        }
        records={rows}
        selectedIds={selected ?? new Set()}
        selectionMode={selected !== null}
      />
    );
  }

  return (
    <>
      <SitePanel.Root title="People">
        <SitePanel.List>
          {peopleFilters.map((entry) => (
            <NavItem
              active={filter === entry.id}
              count={people ? counts[entry.id] : undefined}
              key={entry.id}
              onSelect={() => {
                setFilter(entry.id);
                setOpenId(null);
                setSelected(null);
                setIsImportOpen(false);
              }}
            >
              {entry.label}
            </NavItem>
          ))}
        </SitePanel.List>
      </SitePanel.Root>

      {isImportOpen ? (
        <Suspense fallback={<div className="flex-1" />}>
          <ImportScreen
            checkExisting={peopleImport.checkExisting}
            checkRow={peopleImport.checkRow}
            collection={peopleImportCollection}
            existing={importExisting}
            fieldCopy={peopleImport.fieldCopy}
            fixedFields={peopleImport.fixedFields}
            intro={peopleImport.intro}
            noun={peopleImport.noun}
            onClose={() => setIsImportOpen(false)}
            onImport={importPeople}
            title={peopleImport.title}
            transforms={peopleImport.transforms}
          />
        </Suspense>
      ) : (
      <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <section
          aria-label={title}
          className={cn("flex min-h-0 flex-col border-r border-cms-line-strong", open ? "hidden w-72 shrink-0 xl:flex" : "min-w-0 flex-1")}
        >
          {open ? (
            <RecordListPane collection={PEOPLE_COLLECTION} onCreate={noop} onSelectRecord={setOpenId} records={rows} selectedRecordId={open.id} title={title} />
          ) : (
            <>
              <Toolbar.Root kind="assets" title={title}>
                {selected ? (
                  <>
                    <Toolbar.SelectionTitle count={selectedPeople.length} />
                    <Toolbar.Actions>
                      {selectedPeople.length > 0 ? (
                        <>
                          <Toolbar.ExportSelected onClick={() => exportView(selectedPeople)} />
                          <Toolbar.DeleteSelected disabled={busy} onClick={() => setDeleting(selectedPeople)} />
                        </>
                      ) : null}
                      <Toolbar.CancelSelection onClick={() => setSelected(null)} />
                    </Toolbar.Actions>
                  </>
                ) : (
                  <>
                    <Toolbar.Title>{title}</Toolbar.Title>
                    <Toolbar.BrowseActions
                      onExport={() => exportView(shown)}
                      onImport={() => {
                        setOpenId(null);
                        setIsImportOpen(true);
                      }}
                      onSearch={setQuery}
                      onSelect={people && people.length > 0 ? () => setSelected(new Set()) : undefined}
                      search={query}
                      searchPlaceholder="Search people…"
                    >
                      <ViewOptions<PeopleFilter, PeopleSort> sort={{ label: "Sort by", options: sortOptions, value: sort, defaultValue: "signed-in-desc", onChange: setSort }} />
                    </Toolbar.BrowseActions>
                  </>
                )}
              </Toolbar.Root>
              {body}
              <footer className="flex h-7 shrink-0 items-center border-t border-cms-line px-3">
                {people === null ? null : selected ? (
                  <span className="text-ui tabular-nums text-cms-subtle" role="status">{selectedPeople.length} of {shown.length} selected</span>
                ) : (
                  <PeopleCount shown={shown.length} total={filter === "all" ? counts.all : counts[filter]} />
                )}
              </footer>
            </>
          )}
        </section>

        {open ? (
          <PersonDetail
            busy={busy}
            key={open.id}
            onAction={(action) => void act(open, action)}
            onBack={close}
            onDelete={() => setDeleting([open])}
            person={open}
          />
        ) : null}
      </div>
      )}

      {deleting ? (
        <ConfirmDialog
          {...deletePeopleCopy(deleting)}
          onConfirm={() => void remove(deleting)}
          onOpenChange={(isOpen) => {
            if (!isOpen) setDeleting(null);
          }}
          open
        />
      ) : null}
    </>
  );
}

function PeopleCount({ shown, total }: { shown: number; total: number }) {
  return (
    <span className="text-ui tabular-nums text-cms-subtle">
      <RecordResultCount className="sr-only" count={shown} noun="person" total={total} />
      <span aria-hidden="true">{shown === total ? `${total} ${total === 1 ? "person" : "people"}` : `${shown} of ${total} people`}</span>
    </span>
  );
}

function PersonDetail({
  busy,
  onAction,
  onBack,
  onDelete,
  person
}: {
  busy: boolean;
  onAction: (action: SitePersonAction) => void;
  onBack: () => void;
  onDelete: () => void;
  person: SitePerson;
}) {
  const rootRef = useRef<HTMLElement>(null);
  const [confirmEnable, setConfirmEnable] = useState(false);
  useEffect(() => {
    rootRef.current?.querySelector<HTMLElement>("[data-record-heading]")?.focus({ preventScroll: true });
  }, []);

  const sends = emailAction(person);
  const more: SettingsHeaderMoreItem[] = [];
  if (sends === "password-reset") more.push({ label: "Send password reset", icon: <KeyIcon aria-hidden="true" size={13} />, disabled: busy, onSelect: () => onAction("password-reset") });
  if (sends === "invite") more.push({ label: "Resend invite", icon: <PaperPlaneTiltIcon aria-hidden="true" size={13} />, disabled: busy, onSelect: () => onAction("invite") });
  more.push(
    person.status === "disabled"
      ? { label: "Enable account", icon: <CheckCircleIcon aria-hidden="true" size={13} />, disabled: busy, onSelect: () => setConfirmEnable(true) }
      : { label: "Disable account", icon: <ProhibitIcon aria-hidden="true" size={13} />, disabled: busy, onSelect: () => onAction("disable") }
  );

  return (
    <Layout.Root aria-label={person.name} ref={rootRef}>
      <SettingsHeader
        action={
          <a className={buttonVariants({ size: "sm", variant: "normal" })} href={`mailto:${person.email}`}>
            <EnvelopeIcon aria-hidden="true" size={13} />
            Email
          </a>
        }
        leading={
          <span className="xl:hidden">
            <Tooltip content="Back to people">
              <BareIconButton aria-label="Back to people" onClick={onBack}>
                <ArrowLeftIcon aria-hidden="true" size={16} />
              </BareIconButton>
            </Tooltip>
          </span>
        }
        more={more}
        title={person.name}
      />
      <ScrollArea className="min-h-0 flex-1">
        <Section title="Profile">
          <DetailList>
            <DetailRow label="Name">{person.name}</DetailRow>
            <DetailRow label="Email">{person.email}</DetailRow>
            {person.phone ? <DetailRow label="Phone">{person.phone}</DetailRow> : null}
            <DetailRow label="Joined">{formatDate(person.createdAt)}</DetailRow>
          </DetailList>
        </Section>
        <Section title="Sign-in">
          <DetailList>
            <DetailRow label="Status"><StatusBadge label={personStatusLabels[person.status]} tone={personStatusTones[person.status]} /></DetailRow>
            <DetailRow label="Method">{person.signInMethod ? signInLabels[person.signInMethod] : "Not set up yet"}</DetailRow>
            {person.emailVerified === null ? null : <DetailRow label="Email verified">{person.emailVerified ? "Yes" : "No"}</DetailRow>}
            <DetailRow label="Last signed in"><span className="tabular-nums">{person.lastSignedInAt ? formatDateTime(person.lastSignedInAt) : "Never"}</span></DetailRow>
          </DetailList>
        </Section>
        <AccessHistory key={person.status} personId={person.id} />
        <Section title="Record">
          <DetailList>
            <DetailRow label="Source">{sourceLabels[person.source]}</DetailRow>
            <DetailRow label="Person ID"><code className="font-mono text-ui">{person.id}</code></DetailRow>
          </DetailList>
        </Section>
        <Layout.Footer
          className="gap-3"
          end={
            <Button disabled={busy} onClick={onDelete} variant="danger-subtle">
              <TrashIcon aria-hidden="true" size={13} />
              Delete account
            </Button>
          }
          start={<p className="m-0 min-w-0 truncate text-ui text-cms-subtle">Editors can send a password reset but never see or set a password.</p>}
        />
      </ScrollArea>
      <ConfirmDialog
        confirmDisabled={busy || person.status !== "disabled"}
        confirmLabel="Enable account"
        confirmVariant="primary"
        description={`Allow ${person.name} (${person.email}) to sign in again? Previous sessions will stay signed out.`}
        onConfirm={() => onAction("enable")}
        onOpenChange={setConfirmEnable}
        open={confirmEnable}
        title="Enable this account?"
      />
    </Layout.Root>
  );
}

function AccessHistory({ personId }: { personId: string }) {
  const { people } = useCmsBackend();
  const [history, setHistory] = useState<SitePerson["accessHistory"] | "loading" | "error">("loading");
  const [expanded, setExpanded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!people) return;
    let cancelled = false;
    void people.getPerson(personId).then(
      (detail: SitePerson) => { if (!cancelled) setHistory(detail.accessHistory); },
      () => { if (!cancelled) setHistory("error"); }
    );
    return () => { cancelled = true; };
  }, [people, personId, attempt]);

  if (!history) return null;
  return (
    <Section title="Access history">
      {history === "loading" ? (
        <p className="m-0 text-cms-muted" role="status">Loading changes…</p>
      ) : history === "error" ? (
        <div className="flex flex-wrap items-center gap-2">
          <span role="alert">Couldn’t load access history.</span>
          <Button onClick={() => { setHistory("loading"); setAttempt((n) => n + 1); }}>Try again</Button>
        </div>
      ) : history.length === 0 ? (
        <p className="m-0 text-cms-muted">No access changes recorded.</p>
      ) : (
        <>
          <DetailList>
            {history.slice(0, expanded ? history.length : 3).map(({ changedAt, disabled }, index) => (
              <DetailRow key={index} label={disabled ? "Account disabled" : "Account enabled"}>
                <time className="tabular-nums" dateTime={changedAt} title={changedAt}>{formatDateTime(changedAt)}</time>
              </DetailRow>
            ))}
          </DetailList>
          {history.length > 3 ? (
            <Button aria-expanded={expanded} className="mt-3" onClick={() => setExpanded(!expanded)}>
              {expanded ? "Show fewer changes" : "Show older changes"}
            </Button>
          ) : null}
        </>
      )}
    </Section>
  );
}

const dateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" });
function formatDate(value: string): string {
  const time = Date.parse(value);
  return Number.isNaN(time) ? "—" : dateFormat.format(time);
}

function actionToast(person: SitePerson, action: SitePersonAction, delivery: "email" | "none" | undefined) {
  if ((action === "password-reset" || action === "invite") && delivery === "none") {
    return {
      tone: "warning" as const,
      title: "Email isn’t set up for this site",
      description: `Nothing was sent to ${person.email}. Ask whoever runs the site to connect an email provider.`
    };
  }
  switch (action) {
    case "password-reset":
      return { tone: "success" as const, title: "Password reset sent", description: `${person.email} gets a link to choose a new password.` };
    case "invite":
      return { tone: "success" as const, title: "Invite sent", description: `${person.email} gets a link to set up their account.` };
    case "disable":
      return { tone: "success" as const, title: `Disabled ${person.name}`, description: "They can’t sign in until the account is enabled again." };
    case "enable":
      return { tone: "success" as const, title: `Enabled ${person.name}`, description: "They can sign in again." };
  }
}

function failedTitle(action: SitePersonAction, person: SitePerson): string {
  switch (action) {
    case "password-reset":
      return "Couldn’t send the password reset";
    case "invite":
      return "Couldn’t send the invite";
    case "disable":
      return `Couldn’t disable ${person.name}`;
    case "enable":
      return `Couldn’t enable ${person.name}`;
  }
}
