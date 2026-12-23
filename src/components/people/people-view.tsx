import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeftIcon, CheckCircleIcon, ClipboardTextIcon, EnvelopeIcon, KeyIcon, PaperPlaneTiltIcon, ProhibitIcon, TrashIcon, XIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { useCmsConnection } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import { isCmsError, type CmsPeopleAdapter, type CmsRecordValue, type CustomerReviewQuery, type SitePerson, type SitePersonAction, type SitePersonImport } from "../../cms/types";
import { CustomerReviewDialog } from "./customer-review-dialog";
import { exportRecords } from "../../lib/export-records";
import { formatDateTime } from "../../lib/format";
import { BareIconButton, Button, ConfirmDialog, DetailList, DetailRow, NavItem, ScrollArea, Section, StatusBadge, Tooltip, useToast, type ToastOptions } from "../atoms";
import { buttonVariants } from "../atoms/styles";
import * as Layout from "../editor/record-editor-layout";
import { SettingsHeader, type SettingsHeaderMoreItem } from "../editor/settings-header";
import * as SitePanel from "../site/site-panel";
import { peopleImport, peopleImportCollection } from "../import/area-imports";
import { RecordListPane } from "../workspace/record-list-pane";
import { RecordTable } from "../workspace/record-table";
import * as Toolbar from "../workspace/toolbar";
import { RecordResultCount, ViewOptions, type ViewOption } from "../workspace/record-filters";
import { LazyArea, retryLazy } from "../atoms/lazy-area";
import {
  countPeople,
  deletePeopleCopy,
  emailAction,
  PEOPLE_COLLECTION,
  peopleFilters,
  personStatusLabels,
  personStatusTones,
  refreshPeopleExport,
  signInLabels,
  sourceLabels,
  toPersonRecord,
  viewPeople,
  type PeopleFilter,
  type PeopleSort
} from "./people";

const ImportScreen = retryLazy(() => import("../import/import-screen").then((module) => ({ default: module.ImportScreen })));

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
  const { backend: { people: adapter }, site, workspace } = useCmsConnection();
  if (!adapter) {
    return (
      <div className="grid flex-1 place-items-center p-8 text-center">
        <p className="m-0 text-ui text-cms-subtle">This site has no accounts to manage.</p>
      </div>
    );
  }
  return <PeopleAccess adapter={adapter} key={`${workspace?.key}/${site?.slug}`} site={site?.name ?? "This site"} />;
}

type PeopleProps = { adapter: CmsPeopleAdapter; site: string };

/** Drop all local records, selections, review and import state as soon as access is refused. */
function PeopleAccess(props: PeopleProps) {
  const [refused, setRefused] = useState(false);
  const deny = useCallback(() => setRefused(true), []);
  if (!refused) return <People {...props} onDenied={deny} />;
  return (
    <section className="m-auto grid justify-items-center gap-2">
      <p className="m-0 text-ui text-cms-muted" role="alert">You no longer have access to People.</p>
      <Button autoFocus onClick={() => setRefused(false)}>Check access again</Button>
    </section>
  );
}

function People({ adapter, site, onDenied }: PeopleProps & { onDenied: () => void }) {
  const toast = useToast();
  const active = useRef(false);
  const notices = useRef(new Map<string, boolean>());
  const [people, setPeople] = useState<SitePerson[] | null>(null);
  const importExisting = useMemo(() => peopleImport.existingFrom(people ?? []), [people]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<PeopleFilter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<PeopleSort>("signed-in-desc");
  const [openId, setOpenId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [deleting, setDeleting] = useState<SitePerson[] | null>(null);
  const [removedLogin, setRemovedLogin] = useState<CustomerReviewQuery | null>(null);
  const [review, setReview] = useState<CustomerReviewQuery | "lookup" | null>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const [focusId, setFocusId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  useLayoutEffect(() => {
    const ids = notices.current;
    active.current = true;
    return () => {
      active.current = false;
      ids.forEach((_, id) => toast.dismiss(id));
      ids.clear();
    };
  }, [toast]);

  const refused = useCallback((error: unknown) => {
    if (!isCmsError(error) || (error.code !== "forbidden" && error.code !== "unauthorized")) return false;
    onDenied();
    return true;
  }, [onDenied]);

  const notify = (options: ToastOptions, dismissOnReview = false) => {
    const id = toast.push({ ...options, onClose: () => { notices.current.delete(id); } });
    notices.current.set(id, dismissOnReview);
    return id;
  };

  const startReview = (target: CustomerReviewQuery | "lookup") => {
    // Dismiss unrelated account notices while the operator reviews retained records.
    notices.current.forEach((dismiss, id) => { if (dismiss) toast.dismiss(id); });
    setReview(target);
  };

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    adapter.listPeople().then(
      (list) => {
        if (!cancelled) setPeople(list);
      },
      (error: unknown) => {
        if (!cancelled && !refused(error)) setLoadError(describeCmsError(error));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [adapter, attempt, refused]);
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
    if (!active.current) return;
    const sends = action === "password-reset" || action === "invite";
    if (!sends && accessToast.current) toast.dismiss(accessToast.current.id);
    const pending = sends ? notify({ tone: "loading", title: action === "invite" ? "Sending an invite…" : "Sending a password reset…", description: person.email }) : null;
    setBusy(true);
    try {
      const result = await adapter.personAction(person.id, action);
      if (!active.current) return;
      replace(result.person);
      const done = actionToast(result.person, action, result.delivery);
      if (pending) toast.update(pending, done);
      else {
        const id = notify({ ...done, duration: 6000 }, true);
        accessToast.current = { id, personId: person.id };
      }
    } catch (error) {
      if (!active.current || refused(error)) return;
      const failed = { tone: "error" as const, title: failedTitle(action, person), description: describeCmsError(error) };
      if (pending) toast.update(pending, failed);
      else notify(failed);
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
    }))).catch((error: unknown) => {
      if (active.current) refused(error);
      throw error;
    });
    if (!active.current) return;
    setPeople((current) => [...result.people, ...(current ?? [])]);
    setIsImportOpen(false);
    const ids = result.people.map(({ id }) => id);
    const notice = peopleImport.notice(ids.length, result.skipped);
    const toastId = notify({
      tone: "success",
      ...notice,
      actions: ids.length ? [{ label: "Send invites", onClick: () => void sendInvites(toastId, ids) }] : undefined
    });
  }

  async function sendInvites(toastId: string, ids: string[]) {
    if (!active.current) return;
    toast.update(toastId, { tone: "loading", title: ids.length === 1 ? "Sending an invite…" : `Sending ${ids.length} invites…` });
    try {
      const { sent, delivery } = await adapter.invitePeople(ids);
      if (!active.current) return;
      toast.update(toastId, delivery === "none"
        ? { tone: "warning", title: "Email isn’t set up for this site", description: "No invites were sent. Ask whoever runs the site to connect an email provider." }
        : { tone: "success", title: sent === 1 ? "Sent 1 invite" : `Sent ${sent} invites`, description: "Each person gets a link to set up their account.", duration: 6000 });
    } catch (error) {
      if (!active.current || refused(error)) return;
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
    setRemovedLogin(null);
    setBusy(true);
    const results = await Promise.allSettled(targets.map((person) => adapter.deletePerson(person.id)));
    if (!active.current || results.some((result) => result.status === "rejected" && refused(result.reason))) return;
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
      if (targets.length === 1 && adapter.reviewCustomerData) {
        const { email, customerId } = targets[0];
        setRemovedLogin({ email, customerId });
      }
      notify({ tone: "success", title: targets.length === 1 ? `Deleted the login for ${targets[0].name}` : `Deleted ${targets.length} accounts` }, true);
    } else {
      const reason = results.find((result): result is PromiseRejectedResult => result.status === "rejected")?.reason;
      notify({
        tone: "error",
        title: failed === targets.length ? (targets.length === 1 ? `Couldn’t delete “${targets[0].name}”` : `Couldn’t delete ${failed} accounts`) : `Deleted ${removed.size}, couldn’t delete ${failed}`,
        description: describeCmsError(reason)
      });
    }
  }

  async function exportView(list: SitePerson[]) {
    if (busy) return;
    setBusy(true);
    const pending = notify({ tone: "loading", title: "Checking export access…" });
    try {
      const { people: fresh, records } = await refreshPeopleExport(adapter, list.map(({ id }) => id), { filter, query, sort });
      if (!active.current) return;
      setPeople(fresh);
      if (!records) {
        toast.update(pending, { tone: "warning", title: "People changed", description: "Check the refreshed list before exporting again." });
        return;
      }
      const fileName = exportRecords(PEOPLE_COLLECTION, records.map(toPersonRecord));
      toast.update(pending, { tone: "success", title: `Exported ${records.length} ${records.length === 1 ? "person" : "people"}`, description: `${fileName} is in your downloads.`, duration: 6000 });
    } catch (error) {
      if (!active.current || refused(error)) return;
      toast.update(pending, { tone: "error", title: "Couldn’t export people", description: describeCmsError(error) });
    } finally {
      setBusy(false);
    }
  }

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
          description: filter === "all" ? "People appear here when they sign up on the site, or when you import them." : "Nobody has this status right now."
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
        {adapter.reviewCustomerData && people && !loadError ? (
          <SitePanel.Group>
            <Button className="w-full justify-start" disabled={busy} onClick={() => startReview("lookup")} ref={reviewButton} variant="ghost">
              <ClipboardTextIcon aria-hidden="true" size={14} />
              Review customer data
            </Button>
          </SitePanel.Group>
        ) : null}
      </SitePanel.Root>

      {isImportOpen ? (
        <LazyArea fallback={<div className="flex-1" />} onClose={() => setIsImportOpen(false)}>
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
        </LazyArea>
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
                          <Toolbar.ExportSelected disabled={busy} onClick={() => void exportView(selectedPeople)} />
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
                      onExport={people && !loadError ? () => void exportView(shown) : undefined}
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
              {removedLogin ? (
                <div className="flex items-center gap-2 border-b border-cms-line bg-cms-surface px-3 py-2">
                  <span className="min-w-0 flex-1 break-words text-ui text-cms-muted" role="status">
                    Login deleted. Records for {removedLogin.email} stay on file.
                  </span>
                  <Button autoFocus={!shown.length} disabled={busy} onClick={() => startReview(removedLogin)}>Review records</Button>
                  <BareIconButton aria-label="Dismiss review prompt" onClick={() => { setRemovedLogin(null); reviewButton.current?.focus(); }}>
                    <XIcon aria-hidden="true" size={14} />
                  </BareIconButton>
                </div>
              ) : null}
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
            adapter={adapter}
            busy={busy}
            key={open.id}
            refused={refused}
            onAction={(action) => void act(open, action)}
            onBack={close}
            onDelete={() => setDeleting([open])}
            onReview={open.status === "disabled" && adapter.reviewCustomerData ? () => startReview({ email: open.email, customerId: open.customerId }) : undefined}
            person={open}
          />
        ) : null}
      </div>
      )}

      {review && adapter.reviewCustomerData ? (
        <CustomerReviewDialog
          initial={review === "lookup" ? null : review}
          onClose={() => setReview(null)}
          onDenied={onDenied}
          read={adapter.reviewCustomerData}
          site={site}
        />
      ) : null}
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
      <RecordResultCount className="sr-only" count={shown} noun="person" nouns="people" total={total} />
      <span aria-hidden="true">{shown === total ? `${total} ${total === 1 ? "person" : "people"}` : `${shown} of ${total} people`}</span>
    </span>
  );
}

function PersonDetail({
  adapter,
  refused,
  busy,
  onAction,
  onBack,
  onDelete,
  onReview,
  person
}: {
  adapter: CmsPeopleAdapter;
  refused: (error: unknown) => boolean;
  busy: boolean;
  onAction: (action: SitePersonAction) => void;
  onBack: () => void;
  onDelete: () => void;
  onReview?: () => void;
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
        <AccessHistory adapter={adapter} key={person.status} personId={person.id} refused={refused} />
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
          start={onReview ? (
            <Button disabled={busy} onClick={onReview}><ClipboardTextIcon aria-hidden="true" size={13} />Review customer data</Button>
          ) : <p className="m-0 min-w-0 truncate text-ui text-cms-subtle">Editors can send a password reset but never see or set a password.</p>}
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

function AccessHistory({ adapter, personId, refused }: {
  adapter: CmsPeopleAdapter;
  personId: string;
  refused: (error: unknown) => boolean;
}) {
  const [history, setHistory] = useState<SitePerson["accessHistory"] | "loading" | "error">("loading");
  const [expanded, setExpanded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void adapter.getPerson(personId).then(
      (detail: SitePerson) => { if (!cancelled) setHistory(detail.accessHistory); },
      (error: unknown) => { if (!cancelled && !refused(error)) setHistory("error"); }
    );
    return () => { cancelled = true; };
  }, [adapter, personId, attempt, refused]);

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
