/**
 * Library uploads carry on after someone leaves Assets. This outlives the view:
 * the tab asks before closing while one runs, and whichever Assets view is
 * open when a file arrives shows it. A failure after moving to another site is
 * said on that site, as the first one's messages have gone with it.
 */
type Listener<T> = (record: T) => void;

const listeners = new WeakMap<object, Set<Listener<never>>>();
let inFlight = 0;

type Shown = { title: string; description: string };
/** `elsewhere` is added only when another site is open, so nobody is told to open the one they are on. */
type UploadNotice = Shown & { elsewhere: string };
type OpenSite = { person: string; site: string; show: (notice: Shown) => void };

let openSite: OpenSite | null = null;
/** Failures that arrived while the next site was still opening, for the same person only. */
const unsaid: Array<UploadNotice & { from: OpenSite }> = [];

/** Each site's screen registers its own messages while it is open. */
export function onOpenSite(person: string, site: string, show: OpenSite["show"]): () => void {
  const opened = { person, site, show };
  openSite = opened;
  for (const { from, ...notice } of unsaid.splice(0)) say(from, notice);
  return () => { if (openSite === opened) openSite = null; };
}

function say(from: OpenSite, { title, description, elsewhere }: UploadNotice) {
  if (openSite?.person !== from.person) return;
  openSite.show({ title, description: openSite.site === from.site ? description : `${description} ${elsewhere}` });
}

/** The screen an upload started on, noted so that its end can be told apart from a later one's. */
export const uploadScreen = (): OpenSite | null => openSite;

/**
 * True when the screen the upload started on has gone, taking its messages with
 * it. The notice is said on the screen open now, to the same person only.
 */
export function reportFromClosedSite(sender: OpenSite | null, notice: UploadNotice): boolean {
  if (!sender || openSite === sender) return false;
  if (!openSite) unsaid.push({ ...notice, from: sender });
  else say(sender, notice);
  return true;
}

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
