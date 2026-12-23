import { useEffect, useState } from "react";
import type { CmsRecord } from "../../cms/types";
import { useCmsBackend } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import { useHeldCollections } from "../../workspace";
import { referenceOptions } from "./reference-options";

/** A record that can be linked: its stored value, title, and publish state. */
export type ReferenceChoice = {
  value: string;
  label: string;
  status?: CmsRecord["publishStatus"];
  /** A published version is on the site. */
  live?: boolean;
};

type ChoiceState = {
  source: string;
  /** The adapter these came from: a swapped backend loads afresh. */
  backend: unknown;
  choices: ReferenceChoice[];
  collectionLabel: string;
  error: string | null;
};

/**
 * The records of another collection a reference can point at, loaded through
 * the CMS adapter. `loading` until they arrive; `retry` after an error.
 * `valueField` stores that field instead of the record ID.
 */
export function useReferenceChoices(collectionId: string | undefined, valueField?: string) {
  const { data } = useCmsBackend();
  const heldCollections = useHeldCollections();
  const source = `${collectionId}:${valueField ?? "$id"}`;
  const [state, setState] = useState<ChoiceState | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!collectionId) return;
    let current = true;

    const held = heldCollections().find((item) => item.id === collectionId);
    Promise.all([held ? [held] : data.listCollections(), data.listRecords(collectionId)])
      .then(([collections, { records }]) => {
        if (!current) return;
        const collection = collections.find((item) => item.id === collectionId);
        if (!collection) throw new Error("This related collection is unavailable.");
        const statuses = new Map<string, { status: CmsRecord["publishStatus"]; live: boolean }>();
        for (const record of records) {
          const target = String(valueField ? record.values[valueField] ?? "" : record.id);
          if (target && !statuses.has(target)) statuses.set(target, { status: record.publishStatus, live: Boolean(record.liveValues) });
        }
        const choices = referenceOptions(collection, records, valueField).map((option) => ({ ...option, ...statuses.get(option.value) }));
        setState({ source, backend: data, choices, collectionLabel: collection.label, error: null });
      })
      .catch((error: unknown) => {
        if (current) setState({ source, backend: data, choices: [], collectionLabel: "Related collection", error: describeCmsError(error) });
      });

    return () => { current = false; };
  }, [collectionId, data, heldCollections, valueField, source, attempt]);

  const loaded = state?.source === source && state.backend === data ? state : null;
  return {
    loading: loaded === null,
    choices: loaded?.choices ?? [],
    collectionLabel: loaded?.collectionLabel ?? "Related collection",
    error: loaded?.error ?? null,
    retry: () => { setState(null); setAttempt((current) => current + 1); }
  };
}
