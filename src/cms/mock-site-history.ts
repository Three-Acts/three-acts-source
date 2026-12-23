import { CmsError } from "./types";
import type { PublishedItem, PublishedVersion, SiteHistory } from "./site-history";

type Checkpoint = Omit<PublishedVersion, "itemCount"> & { items: PublishedItem[] };

/**
 * The site after each publish, newest first, with the API's own refusals.
 * `apply` puts a version's content on the live site, and `actor` is who's signed in.
 */
export function createMockSiteHistory({ actor, apply, live }: { actor: () => string | null; apply: (items: PublishedItem[]) => void; live: () => PublishedItem[] }) {
  const checkpoints: Checkpoint[] = [];

  function capture(version: Partial<Checkpoint> = {}) {
    const checkpoint: Checkpoint = {
      revision: crypto.randomUUID(), publishedAt: new Date().toISOString(), actor: actor(), event: "production", restoredFrom: null, items: live(), ...version
    };
    checkpoints.unshift({ ...checkpoint, items: structuredClone(checkpoint.items) });
    return checkpoint;
  }

  const client: SiteHistory = {
    async versions(offset, limit) {
      return checkpoints.slice(offset, offset + limit).map(({ items, ...version }) => ({ ...version, itemCount: items.length }));
    },
    async restore(revision, expectedRevision) {
      const version = checkpoints.find((entry) => entry.revision === revision);
      if (!version) throw new CmsError("not_found", "Version unavailable");
      const current = checkpoints.find(({ event }) => event !== "staging")?.revision ?? null;
      if (current !== expectedRevision) throw new CmsError("conflict", "The site was published again. Reload the versions before restoring.");
      apply(structuredClone(version.items));
      const { publishedAt, revision: restored } = capture({ event: "restored", restoredFrom: version.publishedAt });
      return { revision: restored, publishedAt };
    }
  };

  return { capture, client };
}
