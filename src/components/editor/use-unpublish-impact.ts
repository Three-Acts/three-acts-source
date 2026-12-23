import { useEffect, useState } from "react";
import type { ReferenceUse } from "@three-acts/authoring/cms";
import { useOptionalCmsBackend } from "../../cms/backend-context";
import { describeDeleteImpact } from "../../lib/reference-uses";
import { loadTypedReferenceUses, mergeReferenceUses, typedReferenceSources } from "../../lib/typed-reference-uses";
import { useHeldCollections } from "../../workspace";

/**
 * Who links to the items being unpublished, for the confirmation: the slug
 * links already known, and typed links, read while it is open. `ids` is empty
 * while nothing is being confirmed.
 */
export function useUnpublishImpact(collectionId: string, ids: readonly string[], known: readonly ReferenceUse[] | null): string | null {
  // The editor's parts also work outside a CMS, where there is nothing more to read.
  const data = useOptionalCmsBackend()?.data;
  const held = useHeldCollections();
  const key = data && ids.length && typedReferenceSources(held(), collectionId).length ? JSON.stringify([collectionId, ...ids]) : "";
  const [typed, setTyped] = useState<{ key: string; uses: ReferenceUse[]; complete: boolean } | null>(null);

  useEffect(() => {
    if (!key || !data) return;
    let active = true;
    const [target, ...targets] = JSON.parse(key) as string[];
    void loadTypedReferenceUses(data, held(), target, targets).then((lookup) => {
      if (active) setTyped({ key, ...lookup });
    });
    return () => {
      active = false;
      // The next confirmation reads again.
      setTyped(null);
    };
  }, [data, key, held]);

  const current = typed?.key === key ? typed : null;
  const impact = describeDeleteImpact(collectionId, mergeReferenceUses(known ?? [], current?.uses ?? []));
  const note = !key ? null : !current ? "Checking what else links here…" : current.complete ? null : "Some links to this couldn’t be checked.";
  return [impact, note].filter(Boolean).join(" ") || null;
}
