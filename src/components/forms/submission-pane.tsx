import { useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, CopyIcon, DownloadIcon, EnvelopeIcon, FileTextIcon, GaugeIcon, TrashIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { formatDateTime } from "../../lib/format";
import { answerText, parseSubmissionSnapshot } from "../../lib/form-submission";
import { getRecordTitle } from "../../lib/records";
import { useRecordSession, useWorkspaceActions, type RecordSessionView } from "../../workspace";
import { useNavigationGuard } from "../../workspace/navigation";
import { BareIconButton, Button, ConfirmDialog, DetailList, DetailRow, ScrollArea, Section, Tooltip, useToast } from "../atoms";
import { buttonVariants, focusRing } from "../atoms/styles";
import * as Layout from "../editor/record-editor-layout";
import { SettingsHeader } from "../editor/settings-header";
import { BriefDownload } from "./brief-download";
import { attachmentName, canExportRecords, consentText, deleteSubmissionDescription, emailHref, formLabel, replyHref, submissionSourceNote } from "./submissions";

const selectRecord = (view: RecordSessionView) => view.record;
const selectCollection = (view: RecordSessionView) => view.collection;
const selectError = (view: RecordSessionView) => view.loadError;

/**
 * A form submission, read like a message: what they wrote, who sent it, the
 * other fields the form asked for, then where it came from. Submissions come
 * from the site and can't be edited: Reply opens an email to the sender, and
 * Delete removes it (and its attachment) after a confirmation.
 */
export function SubmissionPane() {
  const record = useRecordSession(selectRecord);
  const collection = useRecordSession(selectCollection);
  const loadError = useRecordSession(selectError);
  const { collections, list, session } = useWorkspaceActions();
  const { guard } = useNavigationGuard();
  const toast = useToast();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const rootRef = useRef<HTMLElement>(null);

  // Opening a submission lands on its title, as opening a record does.
  const recordId = record?.id;
  useEffect(() => {
    if (!recordId) return;
    rootRef.current?.querySelector<HTMLElement>("[data-record-heading]")?.focus({ preventScroll: true });
  }, [recordId]);

  if (!record || !collection) {
    if (loadError) return (
      <section className="m-auto grid justify-items-center gap-3 p-8 text-ui text-cms-text">
        <p role="alert">{loadError}</p>
        <div className="flex gap-2">
          <Button onClick={() => session.select(null)}>Back to submissions</Button>
          <Button onClick={() => session.retryLoad()}>Retry</Button>
        </div>
      </section>
    );
    return (
      <section aria-busy="true" className="grid min-w-0 flex-1 place-items-center bg-cms-bg p-8 text-center">
        <p className="m-0 text-ui text-cms-subtle" role="status">Loading submission…</p>
      </section>
    );
  }

  const values = record.values;
  const manager = canExportRecords(collection);
  const newsletter = values.form === "newsletter";
  const anonymousSignup = newsletter && (values.submittedBy === "Newsletter subscriber" || values.submittedBy === "Newsletter signup request");
  const sender = anonymousSignup ? "Newsletter signup request" : getRecordTitle(collection, record);
  const email = String(values.email ?? "");
  const configured = parseSubmissionSnapshot(values.customFields);
  const formName = configured?.formLabel ?? formLabel(collection, values.form);
  const message = String(values.message ?? "").trim();
  const attachment = String(values.attachment ?? "");
  const briefName = String(values.briefName ?? "");
  const received = String(values.submittedAt || record.createdAt);

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(email);
      toast.push({ tone: "success", title: "Email address copied", duration: 3000 });
    } catch {
      toast.push({ tone: "error", title: "Couldn’t copy the email address", description: "Select the address and copy it manually.", duration: 5000 });
    }
  };

  return (
    <Layout.Root aria-label={`Submission from ${sender}`} id="record-editor" ref={rootRef}>
      <SettingsHeader
        action={
          email ? (
            <a className={buttonVariants({ size: "sm", variant: "normal" })} href={replyHref(email, formName)}>
              <EnvelopeIcon aria-hidden="true" size={13} />
              Reply
            </a>
          ) : null
        }
        leading={
          <span className="xl:hidden">
            <Tooltip content="Back to submissions">
              <BareIconButton aria-label="Back to submissions" onClick={() => guard(() => session.select(null))}>
                <ArrowLeftIcon aria-hidden="true" size={16} />
              </BareIconButton>
            </Tooltip>
          </span>
        }
        more={[
          ...(email ? [{ label: "Copy email address", icon: <CopyIcon aria-hidden="true" size={13} />, onSelect: () => void copyEmail() }] : []),
          ...(manager ? [{ label: "Export as CSV", icon: <DownloadIcon aria-hidden="true" size={13} />, onSelect: () => list.exportRecords([record]) }] : [])
        ]}
        title={sender}
      />

      <ScrollArea className="min-h-0 flex-1">
        {values.unread === "yes" ? <UnreadNotice key={record.id} recordId={record.id} /> : null}
        {message ? (
          <Section title="Message">
            <p className="m-0 whitespace-pre-wrap rounded-cms border border-cms-line bg-cms-surface px-4 py-3 text-ui leading-6 text-cms-text">{message}</p>
          </Section>
        ) : null}

        <Section title="Sender">
          <DetailList>
            {!anonymousSignup ? <DetailRow label="Name">{sender}</DetailRow> : null}
            <DetailRow label="Email">
              {email ? (
                <a className={cn("rounded-cms-sm text-cms-text underline underline-offset-2 hover:text-cms-accent", focusRing)} href={emailHref(email)}>
                  {email}
                </a>
              ) : (
                "—"
              )}
            </DetailRow>
            <DetailRow label="Received"><span className="tabular-nums">{formatDateTime(received)}</span></DetailRow>
          </DetailList>
        </Section>

        <Section title="Fields">
          <DetailList>
            {values.company ? <DetailRow label="Company">{String(values.company)}</DetailRow> : null}
            {values.phone ? <DetailRow label="Phone">{String(values.phone)}</DetailRow> : null}
            <DetailRow label="May store details to reply">{consentText(values.replyConsent)}</DetailRow>
            <DetailRow label="Marketing emails">
              {newsletter && values.marketingConsent === "yes" ? "Yes — product updates and release news" : consentText(values.marketingConsent)}
            </DetailRow>
            {configured?.fields.map((answer) => (
              <DetailRow key={answer.key} label={answer.label}>
                <span className="whitespace-pre-wrap wrap-anywhere">{answerText(answer) || "—"}</span>
              </DetailRow>
            ))}
            {attachment ? <DetailRow label="Attachment"><AttachmentChip url={attachment} /></DetailRow> : null}
            {briefName ? (
              <DetailRow label="Project brief">
                <BriefDownload key={record.id} recordId={record.id} name={briefName} onDenied={() => void collections.refresh()} />
              </DetailRow>
            ) : null}
          </DetailList>
        </Section>

        <Section title="Submission">
          <DetailList>
            <DetailRow label="Form">{formName || "—"}</DetailRow>
            {values.originalForm ? <DetailRow label="Original form ID"><code className="font-mono text-ui">{String(values.originalForm)}</code></DetailRow> : null}
            {newsletter ? <DetailRow label="Request status">Signup requested · Enrolment unconfirmed</DetailRow> : null}
            {values.formRevision ? <DetailRow label="Form revision"><span className="wrap-anywhere">{String(values.formRevision)}</span></DetailRow> : null}
            <DetailRow label="Submission ID"><code className="font-mono text-ui">{String(values.submissionId || record.id)}</code></DetailRow>
            {values.score !== undefined && values.score !== null && values.score !== "" ? (
              <DetailRow label="Lead score">
                <span className="inline-flex items-center gap-1.5 text-cms-accent tabular-nums">
                  <GaugeIcon aria-hidden="true" size={13} />
                  {String(values.score)}
                </span>
              </DetailRow>
            ) : null}
          </DetailList>
        </Section>
        <Layout.Footer
          className="gap-3"
          end={manager ? (
            <Button onClick={() => setConfirmingDelete(true)} variant="danger-subtle">
              <TrashIcon aria-hidden="true" size={13} />
              Delete
            </Button>
          ) : null}
          start={<p className="m-0 min-w-0 truncate text-ui text-cms-subtle">{submissionSourceNote(formName)}</p>}
        />
      </ScrollArea>

      <ConfirmDialog
        confirmLabel="Delete submission"
        description={deleteSubmissionDescription(sender, Boolean(attachment || briefName))}
        onConfirm={() => {
          setConfirmingDelete(false);
          void list.deleteRecords([record.id]);
        }}
        onOpenChange={setConfirmingDelete}
        open={manager && confirmingDelete}
        title="Delete this submission?"
      />
    </Layout.Root>
  );
}

function UnreadNotice({ recordId }: { recordId: string }) {
  const { list } = useWorkspaceActions();
  const [status, setStatus] = useState<"idle" | "saving" | "failed">("idle");
  const button = useRef<HTMLButtonElement>(null);
  async function markRead() {
    if (status === "saving") return;
    const heading = button.current?.closest("#record-editor")?.querySelector<HTMLElement>("[data-record-heading]");
    setStatus("saving");
    try {
      await list.markSubmissionRead(recordId);
      if (heading?.isConnected && (document.activeElement === button.current || document.activeElement === document.body)) {
        heading.focus({ preventScroll: true });
      }
    } catch {
      setStatus("failed");
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cms-line px-4 py-2 text-ui text-cms-muted">
      <span>Unread for everyone</span>
      {status === "failed" ? <span role="alert">Couldn’t mark as read.</span> : null}
      <Button ref={button} aria-disabled={status === "saving"} onClick={() => void markRead()}>
        {status === "saving" ? "Saving…" : status === "failed" ? "Retry" : "Mark as read"}
      </Button>
    </div>
  );
}

/** The file the sender attached: its name, opening it in a new tab or downloading it. */
function AttachmentChip({ url }: { url: string }) {
  const name = attachmentName(url);
  return (
    <a
      className={cn("inline-flex h-9 max-w-full items-center gap-2 rounded-cms border border-cms-line bg-cms-surface px-3 text-cms-text hover:border-cms-line-strong", focusRing)}
      download={name}
      href={url}
      rel="noreferrer"
      target="_blank"
    >
      <FileTextIcon aria-hidden="true" className="shrink-0 text-cms-muted" size={14} />
      <span className="min-w-0 truncate">{name}</span>
      <DownloadIcon aria-hidden="true" className="shrink-0 text-cms-muted" size={14} />
      <span className="sr-only">(download)</span>
    </a>
  );
}
