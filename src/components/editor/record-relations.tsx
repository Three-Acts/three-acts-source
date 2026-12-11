import { useEffect, useState } from "react";
import { Link2 } from "lucide-react";
import type { ReferenceUse } from "@three-acts/authoring/cms";
import { cn } from "../../lib/class-names";
import { useCmsBackend } from "../../cms/backend-context";
import { describeReferenceCount } from "../../lib/reference-uses";
import { loadTypedReferenceUses, mergeReferenceUses } from "../../lib/typed-reference-uses";
import { useCollections, type CollectionsView } from "../../workspace";
import { Button, focusRing } from "../atoms";
import { EditorSection } from "./editor-section";

const SHOWN_USES = 5;

/** Incoming items are management context for the record, rather than slug help. */
export function ReferenceUsesNote({ onOpen, uses }: { onOpen?: (use: ReferenceUse) => void; uses: readonly ReferenceUse[] }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? uses : uses.slice(0, SHOWN_USES);
  return (
    <div className="grid gap-3 text-ui text-cms-text" data-reference-uses="">
      <p className="m-0 flex items-start gap-2">
        <Link2 aria-hidden="true" className="mt-0.5 shrink-0 text-cms-connection" size={13} />
        <span className="min-w-0">Used by {describeReferenceCount([...uses])}.{onOpen ? " Open an item to manage its reference." : null}</span>
      </p>
      <ul aria-label="Items using this record" className="m-0 grid list-none gap-2 p-0">
        {shown.map((use) => (
          <li className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5" key={`${use.collectionId}:${use.id}`}>
            {onOpen ? (
              <button
                className={cn("max-w-full rounded-cms-sm text-left font-medium text-cms-connection underline decoration-cms-connection/50 underline-offset-2 hover:decoration-cms-connection", focusRing)}
                onClick={() => onOpen(use)}
                type="button"
              >
                <span className="break-words">{use.title}</span>
              </button>
            ) : <span className="break-words text-cms-muted">{use.title}</span>}
            <span className="text-cms-subtle">{use.collectionLabel}</span>
          </li>
        ))}
      </ul>
      {uses.length > SHOWN_USES ? (
        <Button className="justify-self-start" onClick={() => setExpanded((value) => !value)} variant="ghost">
          {expanded ? "Show fewer" : `Show all ${uses.length} items`}
        </Button>
      ) : null}
    </div>
  );
}

type RelationsProps = {
  collectionId: string;
  recordId: string;
  uses: readonly ReferenceUse[] | null;
  onOpen?: (use: ReferenceUse) => void;
};

const selectCollections = (view: CollectionsView) => view.items;

/** Legacy slug uses come from the session; typed IDs use the existing list API. */
export function RecordRelations({ collectionId, recordId, uses, onOpen }: RelationsProps) {
  const { data } = useCmsBackend();
  const collections = useCollections(selectCollections);
  const [attempt, setAttempt] = useState(0);
  const [typed, setTyped] = useState<{ source: string; collections: typeof collections; uses: ReferenceUse[]; complete: boolean } | null>(null);
  const source = `${collectionId}:${recordId}`;

  useEffect(() => {
    let active = true;
    void loadTypedReferenceUses(data, collections, collectionId, recordId).then((lookup) => {
      if (active) setTyped({ source, collections, ...lookup });
    });
    return () => { active = false; };
  }, [attempt, collectionId, collections, data, recordId, source]);

  const current = typed?.source === source && typed.collections === collections ? typed : null;
  const incoming = mergeReferenceUses(uses ?? [], current?.uses ?? []);
  const incomplete = current !== null && !current.complete;
  if (incoming.length === 0 && !incomplete) return null;

  return (
    <EditorSection level={3} title="Relations">
      {incoming.length > 0 ? <ReferenceUsesNote key={source} onOpen={onOpen} uses={incoming} /> : null}
      {incomplete ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="m-0 text-ui text-cms-muted" role="status">Some incoming relations could not be checked.</p>
          <Button onClick={() => setAttempt((value) => value + 1)}>Retry</Button>
        </div>
      ) : null}
    </EditorSection>
  );
}
