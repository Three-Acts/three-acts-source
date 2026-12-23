/**
 * Library uploads carry on after someone leaves Assets. This outlives the view:
 * the tab asks before closing while one runs, and whichever Assets view is
 * open when a file arrives shows it.
 */
type Listener<T> = (record: T) => void;

const listeners = new WeakMap<object, Set<Listener<never>>>();
let inFlight = 0;

function askBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = "";
}

/** `scope` is the site's data adapter, so one site never receives another's files. */
export function onLibraryUpload<T>(scope: object, listener: Listener<T>): () => void {
  const own = listeners.get(scope) ?? new Set<Listener<never>>();
  listeners.set(scope, own);
  own.add(listener as Listener<never>);
  return () => { own.delete(listener as Listener<never>); };
}

export async function trackLibraryUpload<T>(scope: object, create: () => Promise<T>, target: Pick<Window, "addEventListener" | "removeEventListener"> = window): Promise<T> {
  if (inFlight++ === 0) target.addEventListener("beforeunload", askBeforeLeaving);
  try {
    const record = await create();
    for (const listener of listeners.get(scope) ?? []) (listener as Listener<T>)(record);
    return record;
  } finally {
    if (--inFlight === 0) target.removeEventListener("beforeunload", askBeforeLeaving);
  }
}
