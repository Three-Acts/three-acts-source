import { useState, type ReactNode } from "react";
import { Form } from "@base-ui/react/form";
import { authApiPaths, type SignInCredentials } from "@three-acts/sdk/auth";
import { apiFetch } from "../lib/api-client";
import { describeAccountError } from "../cms/errors";
import wordmark from "../assets/sign-in-wordmark.svg";
import { Button, FormField, Input, Logo } from "../components/atoms";

export const invalidFieldRing = "data-invalid:outline-2 data-invalid:outline-solid data-invalid:outline-offset-0 focus-visible:data-invalid:outline-3";

export function LoginLoadingScreen({ label = "Loading your session…" }: { label?: string }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-cms-bg px-6 text-cms-text">
      <div className="flex w-full max-w-70 flex-col items-center gap-4" role="status">
        <Logo alt="" className="size-12" />
        <span className="sr-only">{label}</span>
        <div aria-hidden="true" className="h-0.5 w-full overflow-hidden rounded-full bg-cms-raised">
          <div className="h-full w-[76%] rounded-full bg-cms-accent" />
        </div>
      </div>
    </main>
  );
}

export function LoginScreen({
  error,
  isLoading,
  resume = false,
  onSignIn
}: {
  error?: string | null;
  isLoading: boolean;
  resume?: boolean;
  onSignIn: (credentials: SignInCredentials) => void | Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [recover, setRecover] = useState(false);
  if (recover) return <RecoveryRequest email={email} onBack={(address) => { setEmail(address); setRecover(false); }} />;

  return (
    <AuthLayout labelledBy="sign-in-heading">
      <h2 className="m-0 text-ui-lg font-semibold" id="sign-in-heading">{resume ? "Sign in to continue editing" : "Welcome back"}</h2>
      <p className="mb-6 mt-1.5 text-ui text-cms-muted">
        {resume ? "Your session ended. Use the same account to return to your changes. Signing in as another editor discards them." :
          "Sign in with the email address and password provided by your workspace administrator."}
      </p>
      {/* Base UI validates required fields and focuses the first error on submit. */}
      <Form className="grid" onFormSubmit={() => { if (!isLoading) void onSignIn({ email, password }); }}>
        <FormField label="Email" messages={{ valueMissing: "Enter your email address.", typeMismatch: "Enter a full email address, like name@studio.com." }} required>
          <Input
            autoComplete="email"
            autoFocus
            className={invalidFieldRing}
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
        </FormField>
        <FormField label="Password" messages={{ valueMissing: "Enter your password." }} required>
          <Input
            autoComplete="current-password"
            className={invalidFieldRing}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </FormField>
        <Button className="-mt-2 mb-2 justify-self-end" disabled={isLoading} onClick={() => { setPassword(""); setRecover(true); }} variant="ghost">
          Forgot password?
        </Button>
        <Button className="mt-2 w-full" disabled={isLoading} focusableWhenDisabled size="md" type="submit" variant="primary">
          {isLoading ? "Signing in…" : "Log in"}
        </Button>
      </Form>
      {error ? (
        <p className="mb-0 mt-3 text-ui text-cms-danger" role="alert">
          {error}
        </p>
      ) : null}
    </AuthLayout>
  );
}

export function RecoveryRequest({ email, onBack, invitation = false }: { email: string; onBack: (address: string) => void; invitation?: boolean }) {
  const [address, setAddress] = useState(email);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  async function request() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await apiFetch(authApiPaths.requestEditorReset(), { method: "POST", body: JSON.stringify({ email: address }) });
      setSent(true);
    } catch (cause) {
      setError(describeAccountError(cause, "Password reset"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthLayout labelledBy="recovery-heading">
      <h2 className="m-0 text-ui-lg font-semibold" id="recovery-heading">{sent ? "Check your email" : "Reset your editor password"}</h2>
      <p className="mb-6 mt-1.5 text-ui text-cms-muted" role="status">
        {sent ? "If this email has an editor password, you’ll receive a link that works once for one hour. Check your spam folder or contact your administrator if it doesn’t arrive." :
          "Request a link to choose a new password. Keep this tab open so you can return here afterwards."}
        {invitation && " You’ll still need to accept this invitation."}
      </p>
      {!sent && (
        <Form className="grid" onFormSubmit={() => void request()}>
          <FormField label="Editor email" messages={{ valueMissing: "Enter your email address.", typeMismatch: "Enter a valid email address." }} required>
            <Input autoComplete="email" autoFocus className={invalidFieldRing} onChange={(event) => setAddress(event.target.value)}
              readOnly={invitation || busy} required type="email" value={address} />
          </FormField>
          <Button disabled={busy} size="md" type="submit" variant="primary">{busy ? "Requesting link…" : "Email me a reset link"}</Button>
        </Form>
      )}
      {error && <p className="mt-3 text-ui text-cms-danger" role="alert">{error}</p>}
      <Button autoFocus={sent} key={sent ? "done" : "back"} className="mt-3 w-full" disabled={busy} onClick={() => onBack(address)}>
        Back to {invitation ? "invitation" : "sign-in"}
      </Button>
    </AuthLayout>
  );
}

/**
 * The sign-in page's two halves: the brand panel, and the form side under the
 * wordmark. The invitation screen uses the same frame, so accepting an
 * invitation looks like signing in.
 */
export function AuthLayout({ children, labelledBy }: { children: ReactNode; labelledBy: string }) {
  return (
    <main className="flex min-h-dvh flex-col justify-center gap-8 bg-cms-bg p-6 text-cms-text lg:flex-row lg:justify-normal lg:gap-16">
      <section className="flex items-center justify-center rounded-cms-lg bg-cms-raised px-6 py-8 lg:min-w-0 lg:flex-1 lg:p-3">
        <div className="w-full max-w-95">
          <h1 className="m-0 font-serif text-display font-semibold tracking-tight">Back of house.</h1>
          <p className="m-0 text-ui leading-6 text-cms-muted">
            Sign in to manage content for your client workspaces. Each workspace is private, and only assigned editors can access its collections, assets, and drafts.
          </p>
        </div>
      </section>

      <section aria-labelledby={labelledBy} className="flex min-w-0 flex-col items-center justify-center gap-8 py-2 lg:flex-1 lg:gap-12 lg:py-0">
        <img alt="Three Acts" className="block h-auto shrink-0" src={wordmark} width={100} />
        <div className="w-full max-w-95">{children}</div>
      </section>
    </main>
  );
}
