import { useEffect, useMemo, useRef, useState } from "react";
import { useCmsConnection } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import type { CmsCollectionSummary, CmsRecord } from "../../cms/types";
import { lastRestore, rememberRestore, restoreDigest, restoreScope, type RestoreReceipt } from "../../lib/restore-operation";
import { ImportFailedError, type ListImportOptions } from "../../workspace/record-list";
import { useWorkspaceActions } from "../../workspace/hooks";
import { Button, Modal } from "../atoms";
import { submissionImport, submissionRows } from "./area-imports";
import { ImportScreen, type SubmissionReview } from "./import-screen";

type Props = {
  collection: CmsCollectionSummary;
  form: { value: string; label: string };
  importRecords: (rows: CmsRecord["values"][], options?: ListImportOptions) => Promise<void>;
  onClose: () => void;
};

type Review = { receipt: RestoreReceipt; found?: number; error?: string };

/** An ambiguous write stays tied to the reviewed file, skips, mapping and original fallback date. */
export function SubmissionImport({ collection, form, importRecords, onClose }: Props) {
  const { backend, workspace, site } = useCmsConnection();
  const { list } = useWorkspaceActions();
  const setup = useMemo(() => submissionImport(form.label, form.value), [form.label, form.value]);
  const key = restoreScope(backend.name, workspace?.key, site?.slug, form.value);
  const [review, setReview] = useState<Review | null>(() => {
    const receipt = lastRestore(key);
    return receipt && !receipt.complete ? { receipt } : null;
  });
  const [checking, setChecking] = useState(false);
  const mounted = useRef(false);
  const checked = useRef<string | null>(null);
  const intentional = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function check(receipt: RestoreReceipt) {
    setChecking(true);
    try {
      const { id, count } = receipt;
      const { found, refreshError } = await list.checkRestore(id, count);
      if (!mounted.current) return;
      checked.current = id;
      if (!refreshError && found === count && lastRestore(key)?.id === id) rememberRestore(key, { ...receipt, complete: true });
      setReview({ receipt, found, error: refreshError ? `Couldn’t refresh the submissions list. ${refreshError}` : undefined });
    } catch (error) {
      if (mounted.current) setReview({ receipt, error: describeCmsError(error) });
    } finally {
      if (mounted.current) setChecking(false);
    }
  }

  async function submit(rows: CmsRecord["values"][], source?: SubmissionReview) {
    const digest = await restoreDigest([source, rows]);
    if (!mounted.current) return;
    const last = lastRestore(key);
    const retry = last && !last.complete && last.digest === digest && checked.current === last.id;
    if (!intentional.current && last && !retry && (!last.complete || last.digest === digest)) {
      setReview({ receipt: last, found: last.complete ? last.count : undefined });
      return;
    }
    const receipt: RestoreReceipt = retry && !intentional.current ? last : {
      id: crypto.randomUUID(), digest, startedAt: new Date().toISOString(), count: rows.length, complete: false
    };
    intentional.current = false;
    checked.current = null;
    rememberRestore(key, receipt);
    try {
      const prepared = !source?.backup ? submissionRows(rows, form.value, new Date(receipt.startedAt)) : rows;
      await importRecords(prepared, {
        notice: () => setup.notice(prepared),
        restore: { id: receipt.id, count: receipt.count },
        isCurrent: () => mounted.current
      });
      if (lastRestore(key)?.id === receipt.id) rememberRestore(key, { ...receipt, complete: true });
    } catch (error) {
      if (error instanceof ImportFailedError && error.refused) {
        if (lastRestore(key)?.id === receipt.id) rememberRestore(key, last);
        if (mounted.current) throw error;
      } else if (mounted.current) {
        setReview({ receipt });
      }
    }
  }

  const checkedCount = review?.found;
  const complete = review && checkedCount === review.receipt.count;
  return (
    <>
      <ImportScreen
        checkRow={setup.checkRow}
        collection={collection}
        fieldCopy={setup.fieldCopy}
        fieldKeys={setup.fieldKeys}
        intro={setup.intro}
        noun={setup.noun}
        onClose={onClose}
        onImport={submit}
        restoring
        title={setup.title}
      />
      {review ? (
        <Modal
          footer={<>
            {!complete || review.error ? <Button disabled={checking} onClick={onClose}>Close</Button> : null}
            {checkedCount !== undefined && review.error ? (
              <Button disabled={checking} onClick={() => void check(review.receipt)} variant="primary">{checking ? "Refreshing…" : "Refresh submissions"}</Button>
            ) : checkedCount === undefined ? (
              <Button disabled={checking} onClick={() => void check(review.receipt)} variant="primary">{checking ? "Checking…" : "Check previous import"}</Button>
            ) : (
              <>
                <Button onClick={() => { intentional.current = true; setReview(null); }}>Start a separate import</Button>
                {checkedCount === 0 ? <Button onClick={() => setReview(null)} variant="primary">Review and retry</Button> : null}
                {complete ? <Button onClick={onClose} variant="primary">Done</Button> : null}
              </>
            )}
          </>}
          onClose={() => { if (!checking) onClose(); }}
          open
          title={complete ? "Imported submissions" : "Previous import"}
        >
          <p className="m-0 text-cms-text" role="status">
            {checkedCount === undefined ? `Check whether the previous ${review.receipt.count} submission${review.receipt.count === 1 ? "" : "s"} arrived before trying again.`
              : complete ? `${checkedCount} submission${checkedCount === 1 ? " was" : "s were"} imported. No need to retry.`
              : `${checkedCount} of ${review.receipt.count} found. Check the submissions list before starting another import.`}
          </p>
          {review.error ? <p className="mb-0 text-cms-danger" role="alert">{review.error}</p> : null}
          {checkedCount !== undefined && !review.error ? (
            <p className="mb-0 text-cms-muted">
              {checkedCount === 0 ? "Retry with the same file, mapping and skipped rows. " : ""}
              A separate import creates new copies.
            </p>
          ) : null}
        </Modal>
      ) : null}
    </>
  );
}
