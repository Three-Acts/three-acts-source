import { describeCmsError } from "../../cms/errors";
import { isCmsError, type CmsDataAdapter, type CmsRecord } from "../../cms/types";

type Patch = CmsRecord["values"];
type Replacement = { prepare: () => Promise<Patch>; onSaved: (saved: CmsRecord) => void };
const conflictMessage = "This asset changed elsewhere. Your changes are still shown.";

export type AssetEdit = {
  record: CmsRecord;
  status: "saving" | "saved" | "failed" | "conflict" | "reloading";
  message?: string;
  replacing?: boolean;
};

type Changes = {
  confirmed: CmsRecord;
  pending: Patch;
  unconfirmed?: Patch;
  replacement?: Replacement;
};

function sameValue(key: string, a: Patch, b: Patch) {
  return a[key] === b[key] || (key === "uploadedAt" && Date.parse(String(a[key])) === Date.parse(String(b[key])));
}

/** One queue per file. Subscribers may leave the library while a write finishes. */
export function createAssetEdits(data: Pick<CmsDataAdapter, "getRecord" | "saveRecord">, collection: string) {
  const changes = new Map<string, Changes>();
  const listeners = new Set<() => void>();
  let snapshot = new Map<string, AssetEdit>();

  function notify(next: Map<string, AssetEdit>) {
    snapshot = next;
    listeners.forEach((listener) => listener());
  }

  function show(edit: Changes, status: AssetEdit["status"], message?: string) {
    const record = edit.confirmed;
    notify(new Map(snapshot).set(record.id, {
      record: { ...record, values: { ...record.values, ...edit.pending } },
      status, message, replacing: Boolean(edit.replacement)
    }));
  }

  // Only remove edits that the server acknowledged. A field may have changed
  // again while the request was in flight, including a toggle back to false.
  function acknowledge(edit: Changes, sent: Patch, saved: CmsRecord) {
    edit.confirmed = saved;
    edit.unconfirmed = undefined;
    for (const key of Object.keys(sent)) {
      if (edit.pending[key] === sent[key]) delete edit.pending[key];
    }
    if (sent.file && edit.replacement) {
      const replacement = edit.replacement;
      edit.replacement = undefined;
      replacement.onSaved(saved);
    }
  }

  async function reconcile(edit: Changes, sent: Patch): Promise<"applied" | "unchanged" | "conflict"> {
    const latest = await data.getRecord(collection, edit.confirmed.id);
    // A queued replacement has not necessarily uploaded yet. Its intended
    // base file is still the one the editor saw, even if the alt text matches.
    const before = edit.confirmed.values.file;
    const expected = Object.hasOwn(sent, "file") ? sent.file : before;
    if (latest.values.file !== before && latest.values.file !== expected) return "conflict";
    const applied = Object.keys(sent).every((key) => sameValue(key, latest.values, sent));
    // Another edit to a later queued field is still a real conflict.
    const divergent = Object.keys(edit.pending).some((key) =>
      !sameValue(key, latest.values, edit.confirmed.values) && !sameValue(key, latest.values, sent));
    if (applied && !divergent) {
      acknowledge(edit, sent, latest);
      return "applied";
    }
    return latest.modifiedAt === edit.confirmed.modifiedAt ? "unchanged" : "conflict";
  }

  async function drain(edit: Changes) {
    show(edit, "saving");
    const id = edit.confirmed.id;
    try {
      while (Object.keys(edit.pending).length || edit.replacement) {
        const previous = edit.unconfirmed;
        if (previous) {
          const result = await reconcile(edit, previous);
          if (result === "applied") continue;
          if (result === "conflict") return show(edit, "conflict", conflictMessage);
        }
        const base = edit.confirmed;
        const sent = { ...edit.pending, ...await edit.replacement?.prepare() };
        edit.unconfirmed = sent;
        try {
          const saved = await data.saveRecord(collection, { ...base, values: { ...base.values, ...sent } }, { expectedModifiedAt: base.modifiedAt });
          acknowledge(edit, sent, saved);
        } catch (error) {
          // The first request can commit between our retry read and write.
          if (previous && isCmsError(error) && error.code === "conflict") {
            edit.unconfirmed = previous;
            if (await reconcile(edit, previous) === "applied") continue;
          }
          throw error;
        }
      }
      changes.delete(id);
      show(edit, "saved");
    } catch (error) {
      const conflict = isCmsError(error) && error.code === "conflict";
      show(edit, conflict ? "conflict" : "failed", conflict ? conflictMessage : describeCmsError(error));
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    snapshot: () => snapshot,
    // Retain in-flight edits during a fresh list read, including a save which
    // completed between starting the read and receiving an older list.
    refresh(loaded: CmsRecord[]) {
      const next = new Map(snapshot);
      for (const row of loaded) {
        const entry = snapshot.get(row.id);
        if (entry?.status === "saved" && Date.parse(entry.record.modifiedAt) <= Date.parse(row.modifiedAt)) next.delete(row.id);
      }
      notify(next);
    },
    forget(ids: Set<string>) {
      const next = new Map(snapshot);
      for (const id of ids) next.delete(id);
      notify(next);
    },
    save(record: CmsRecord, patch: Patch, replacement?: Replacement) {
      const current = changes.get(record.id);
      const edit: Changes = current ?? { confirmed: snapshot.get(record.id)?.record ?? record, pending: {} };
      Object.assign(edit.pending, patch);
      if (replacement && !edit.replacement) edit.replacement = replacement;
      changes.set(record.id, edit);
      if (!current) return drain(edit);
      const entry = snapshot.get(record.id)!;
      show(edit, entry.status, entry.message);
    },
    retry(id: string) {
      const edit = changes.get(id);
      if (edit && snapshot.get(id)?.status === "failed") return drain(edit);
    },
    async discard(id: string) {
      const edit = changes.get(id);
      const status = snapshot.get(id)?.status;
      if (!edit || (status !== "failed" && status !== "conflict")) return;
      show(edit, "reloading");
      try {
        const confirmed = await data.getRecord(collection, id);
        changes.delete(id);
        show({ confirmed, pending: {} }, "saved");
      } catch (error) {
        if (isCmsError(error) && error.code === "not_found") {
          // The editor chose to discard and there is no server row to reload.
          changes.delete(id);
          const next = new Map(snapshot);
          next.delete(id);
          notify(next);
          return "removed";
        }
        show(edit, status, describeCmsError(error));
      }
    }
  };
}

// The adapter is created for a single signed-in editor and site. Internal
// navigation keeps that adapter, signing out or switching sites replaces it.
const libraries = new WeakMap<CmsDataAdapter, Map<string, ReturnType<typeof createAssetEdits>>>();

export function assetEdits(data: CmsDataAdapter, collection: string) {
  const site = libraries.get(data) ?? new Map<string, ReturnType<typeof createAssetEdits>>();
  libraries.set(data, site);
  const edits = site.get(collection) ?? createAssetEdits(data, collection);
  site.set(collection, edits);
  return edits;
}
