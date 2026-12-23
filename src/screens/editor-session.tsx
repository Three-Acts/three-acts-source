import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { authApiPaths, sameSession, type Session, type SessionResponse } from "@three-acts/sdk/auth";
import { useAuth } from "@three-acts/sdk/auth/react";
import { setEditorLocked } from "../auth/editor-lock";
import { sessionStore } from "../auth/session-store";
import type { ResolvedCmsBackend } from "../cms/resolve-backend";
import { WORKSPACES_PATH } from "../cms/workspace-paths";
import { Button } from "../components/atoms";
import { apiFetch } from "../lib/api-client";
import { LazyArea, retryLazy } from "../components/atoms/lazy-area";
import { AuthLayout, LoginLoadingScreen, LoginScreen } from "./login-screen";

// The dashboard and the editor are most of the app: the login form doesn't wait for them.
type Workspaces = { default: typeof import("./client-workspaces").ClientWorkspaces };
let arrived: Workspaces | undefined;
const loadWorkspaces = () => import("./client-workspaces").then((module) => (arrived = { default: module.ClientWorkspaces }));
// Already here: answered at once, or React shows the loading screen for a moment first.
const ClientWorkspaces = retryLazy(() => arrived ? { then: (ready?: (module: Workspaces) => void) => ready?.(arrived!) } as unknown as Promise<Workspaces> : loadWorkspaces());
// Fetched at once, alongside the session check or while the form is filled in,
// so neither a reload nor signing in waits for it. A failure is reported where it's used.
void loadWorkspaces().catch(() => undefined);

type EditorScope = { key: string; site?: string };

// A native modal also covers portals, restores focus and keeps global shortcuts
// from acting on the editor while the directory is being checked.
function Lock({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const href = window.location.href;
    function protect(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }
    function stay(event: PopStateEvent) {
      event.stopImmediatePropagation();
      window.history.pushState(null, "", href);
    }
    setEditorLocked(true);
    window.dispatchEvent(new Event("editor-session-locked"));
    window.addEventListener("keydown", protect, true);
    window.addEventListener("popstate", stay, true);
    dialog.showModal();
    return () => {
      window.removeEventListener("keydown", protect, true);
      window.removeEventListener("popstate", stay, true);
      dialog.close();
      setEditorLocked(false);
      // Chromium can leave the restored field looking focused but ignoring
      // typing once the dialog is gone: focus it again after it is removed.
      window.setTimeout(() => {
        const active = document.activeElement;
        if (active instanceof HTMLElement && active !== document.body) {
          active.blur();
          active.focus({ preventScroll: true });
        }
      });
    };
  }, []);
  return createPortal(
    <dialog aria-label="Resume workspace" className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-cms-bg p-0 backdrop:bg-cms-bg"
      onCancel={(event) => event.preventDefault()} ref={ref}>{children}</dialog>,
    document.body
  );
}

export function EditorSession({ cms, joined, onSignOut }: { cms: ResolvedCmsBackend; joined?: string; onSignOut: () => Promise<void> }) {
  const { error, isLoading, session, signIn } = useAuth();
  const [open, setOpen] = useState(session);
  const [failure, setFailure] = useState<"unavailable" | "retry">();
  const [attempt, setAttempt] = useState(0);
  const scope = useRef<EditorScope | undefined>(undefined);
  const onScopeChange = useCallback((value: EditorScope | undefined) => { scope.current = value; }, []);
  const restored = useRef(false);

  // A different editor gets a clean, keyed workspace. A renewed bearer for the
  // same editor must prove current access before the old tree is uncovered.
  if (session && (!open || open.user.id !== session.user.id || open.user.email !== session.user.email)) {
    setOpen(session);
    setFailure(undefined);
  }
  const locked = !!open && !sameSession(open, session);

  useLayoutEffect(() => {
    if (!locked && restored.current) {
      restored.current = false;
      window.dispatchEvent(new Event("editor-session-restored"));
    }
  }, [locked]);

  useEffect(() => {
    if (!locked || !session) return;
    const request = new AbortController();
    const { signal } = request;
    const current = () => !signal.aborted && sameSession(cms.authClient.getSession(), session);
    async function check(candidate: Session) {
      const expected = scope.current;
      const actor = cms.mode === "mock" ? cms.authClient.getUser() :
        (await apiFetch<SessionResponse>(authApiPaths.session(), { signal })).user;
      if (!current()) return;
      if (actor?.scope !== "cms" || actor.id !== candidate.user.id || actor.email !== candidate.user.email) {
        if (cms.mode === "rest" && sameSession(sessionStore.getState(), candidate)) sessionStore.set(null);
        else setFailure("unavailable");
        return;
      }
      const directory = await cms.listWorkspaces(signal);
      if (!current()) return;
      const workspace = directory.find(({ key }) => key === expected?.key);
      if (expected && (!workspace || (expected.site && !workspace.sites.some(({ slug }) => slug === expected.site)))) {
        setFailure("unavailable");
        return;
      }
      restored.current = true;
      setOpen(candidate);
    }
    void check(session).catch(() => { if (current()) setFailure("retry"); });
    return () => request.abort();
  }, [attempt, cms, locked, session]);

  const login = <LoginScreen error={error} isLoading={isLoading} onSignIn={signIn} resume={locked} />;
  if (!open) return login;
  async function leave() {
    await onSignOut();
    if (!cms.authClient.getSession()) setOpen(null);
  }
  return (
    <>
      <LazyArea className="min-h-dvh bg-cms-bg" fallback={<LoginLoadingScreen />}>
        <ClientWorkspaces cms={cms} initialNotice={joined ? { joined } : undefined} key={JSON.stringify([open.user.id, open.user.email])} onScopeChange={onScopeChange}
          onSignOut={leave} user={open.user} />
      </LazyArea>
      {locked && (
        <Lock>
          {!session ? login : failure ? (
            <AuthLayout labelledBy="verify-heading">
              <h2 className="m-0 text-ui-lg font-semibold" id="verify-heading">
                {failure === "retry" ? "Couldn’t check workspace access" : "This workspace is unavailable"}
              </h2>
              <p className="mb-4 mt-2 text-ui text-cms-muted" role="alert">
                {failure === "retry" ? "Check your connection. Your changes are still in this tab." :
                  "Ask your administrator to check your access. Leaving this tab will discard unsaved changes."}
              </p>
              <Button autoFocus onClick={() => { setFailure(undefined); setAttempt((count) => count + 1); }} variant="primary">Retry</Button>
              <Button className="ml-2" onClick={() => window.location.replace(WORKSPACES_PATH)}>Return to workspaces</Button>
            </AuthLayout>
          ) : <LoginLoadingScreen label="Checking workspace access…" />}
        </Lock>
      )}
    </>
  );
}
