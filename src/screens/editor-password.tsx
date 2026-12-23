import { useLayoutEffect, useState } from "react";
import { Form } from "@base-ui/react/form";
import { ApiRequestError } from "@three-acts/sdk";
import { authApiPaths, sameSession } from "@three-acts/sdk/auth";
import { sessionStore } from "../auth/session-store";
import { describeAccountError } from "../cms/errors";
import { WORKSPACES_PATH } from "../cms/workspace-paths";
import { Button, FormField, Input } from "../components/atoms";
import { apiFetch } from "../lib/api-client";
import { AuthLayout, invalidFieldRing, RecoveryRequest } from "./login-screen";

export function EditorPassword() {
  const [token, setToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token"));
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [request, setRequest] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function submit() {
    if (!token || busy) return;
    setError("");
    if (repeat !== password) {
      setMismatch(true);
      return;
    }
    setBusy(true);
    const captured = sessionStore.getState();
    try {
      const { editorId } = await apiFetch<{ editorId: string }>(authApiPaths.resetEditorPassword(), {
        method: "POST", body: JSON.stringify({ token, password })
      });
      if (captured?.user.id === editorId && sameSession(sessionStore.getState(), captured)) sessionStore.set(null);
      setDone(true);
      setPassword("");
      setRepeat("");
      setToken(null);
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.code === "invalid_link") setToken(null);
      else setError(describeAccountError(cause, "Saving your password"));
    } finally {
      setBusy(false);
    }
  }

  if (request) return <RecoveryRequest email="" onBack={() => window.location.replace(WORKSPACES_PATH)} />;
  return (
    <AuthLayout labelledBy="password-heading">
      <h2 className="m-0 text-ui-lg font-semibold" id="password-heading">
        {done ? "Editor password saved" : token ? "Choose a new editor password" : "This link is no longer valid"}
      </h2>
      {done ? (
        <p className="mt-2 text-ui" role="status">
          Return to your original tab to sign in or accept your invitation with your new password.{" "}
          <a className="underline underline-offset-2" href={WORKSPACES_PATH}>Sign in here</a>
        </p>
      ) : token ? (
        <Form className="mt-4 grid" onFormSubmit={() => void submit()}>
          <FormField description="Use at least 8 characters." label="New password" required>
            <Input autoComplete="new-password" autoFocus className={invalidFieldRing} minLength={8}
              onChange={(event) => { setPassword(event.target.value); setMismatch(false); }} required type="password" value={password} />
          </FormField>
          <FormField error={mismatch ? "The passwords must match." : undefined} label="Confirm password" required>
            <Input autoComplete="new-password" className={invalidFieldRing}
              onChange={(event) => { setRepeat(event.target.value); setMismatch(false); }} required type="password" value={repeat} />
          </FormField>
          <Button disabled={busy} size="md" type="submit" variant="primary">{busy ? "Saving…" : "Save password"}</Button>
          {error && <p className="mt-3 text-ui text-cms-danger" role="alert">{error}</p>}
        </Form>
      ) : (
        <>
          <p className="mb-4 mt-2 text-ui text-cms-muted" role="alert">Open the full link from your email. Each link works once for one hour.</p>
          <Button onClick={() => setRequest(true)} variant="primary">Request a new link</Button>
        </>
      )}
    </AuthLayout>
  );
}
