import { useState } from "react";
import { useCmsBackend } from "../../cms/backend-context";
import type { CmsCollection } from "../../cms/types";
import { useSitePublishing } from "../../hooks/use-site-publishing";
import { Button, Modal } from "../atoms";
import { recordPath, type PreviewTarget } from "./preview-document";

type Props = {
  /** The collection of the open record. */
  collection?: CmsCollection;
  finalFocus: () => HTMLElement | true;
  onClose: () => void;
  /** Opens Settings › Publishing, for people who can set up staging. */
  onSetUp?: () => void;
  target?: PreviewTarget;
};

/** Previews a saved draft on the staging site, for sites that can't show drafts here. */
export function StagingPreviewDialog({ collection, finalFocus, onClose, onSetUp, target }: Props) {
  const { data } = useCmsBackend();
  const { info, infoState, previewOnStaging, refresh, running } = useSitePublishing();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const ready = Boolean(info?.destinations?.staging && info.environments?.staging?.version);

  async function build() {
    setState("busy");
    try {
      const record = target && await data.getRecord(target.collectionId, target.recordId);
      previewOnStaging({
        path: recordPath(collection, record?.values),
        record: record && target ? { collectionId: target.collectionId, id: record.id, modifiedAt: record.modifiedAt } : undefined
      });
      onClose();
    } catch {
      setState("failed");
    }
  }

  const loading = !ready && infoState === "loading";
  const failed = !ready && infoState === "error";
  return (
    <Modal
      finalFocus={finalFocus}
      footer={ready ? <>
        <Button onClick={onClose}>Cancel</Button>
        <Button disabled={state === "busy" || running !== null} onClick={() => void build()} variant="primary">Build preview</Button>
      </> : <>
        <Button onClick={onClose}>Close</Button>
        {failed ? <Button onClick={() => void refresh()} variant="primary">Try again</Button> : null}
        {!loading && !failed && onSetUp ? <Button onClick={onSetUp} variant="primary">Open publishing settings</Button> : null}
      </>}
      onClose={onClose}
      open
      title={ready || loading || failed ? "Preview on the staging site" : "Staging isn’t ready yet"}
    >
      {ready ? (
        <div className="grid gap-3 text-ui text-cms-text">
          <p className="m-0">
            {target
              ? "You’ll see your website with the item you have open and everything that’s queued to publish. Your live site doesn’t change."
              : "You’ll see your website with everything that’s queued to publish. Your live site doesn’t change."}
          </p>
          <ul className="m-0 list-disc space-y-1 pl-4 text-cms-muted">
            <li>It replaces what’s on the staging site now.</li>
            <li>Anyone with the link can open it.</li>
            <li>It takes about a minute. We’ll tell you when it’s ready.</li>
          </ul>
          {running ? <p className="m-0 text-cms-muted" role="status">Another build is running. You can start this one when it finishes.</p> : null}
          {state === "failed" ? <p className="m-0 text-cms-danger" role="alert">The saved item couldn’t be loaded. Check your connection and try again.</p> : null}
        </div>
      ) : loading ? <p className="m-0 text-ui text-cms-muted" role="status">Checking the staging site…</p>
        : failed ? <p className="m-0 text-ui text-cms-text" role="alert">The staging site couldn’t be checked. Check your connection and try again.</p>
        : <p className="m-0 text-ui text-cms-text">Previews open on this website’s staging site, which hasn’t been set up. {onSetUp ? "Connect it in Settings, under Publishing." : "Ask your site administrator to connect it."}</p>}
    </Modal>
  );
}
