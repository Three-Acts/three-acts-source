import { useCallback, useEffect, useState } from "react";
import { Form } from "@base-ui/react/form";
import { Lock } from "lucide-react";
import type { InvitationPreview } from "@three-acts/authoring/agency";
import type { Session } from "@three-acts/sdk/auth";
import { ApiRequestError } from "@three-acts/sdk";
import { Button, FormField, Input, ToastProvider } from "../components/atoms";
import { KEPT_COPY, RETRY_COPY, useActionToasts } from "../components/dashboard/action-toasts";
import type { AgencyClient } from "../cms/agency-client";
import { AuthLayout, invalidFieldRing, LoginLoadingScreen } from "./login-screen";

const MIN_PASSWORD = 8;
const FAILED_TITLE = "Couldn’t accept the invitation";

type Unusable = { title: string; description: string };

type Load =
  | { status: "loading" }
  | { status: "ready"; preview: InvitationPreview }
  | ({ status: "unusable" } & Unusable)
  | { status: "error" };

type InvitationScreenProps = {
  agency: AgencyClient;
  /** The link's token; empty when the link lost it. */
  token: string;
  /** The email of whoever is signed in on this browser, if anyone. */
  signedInAs?: string;
  onAccepted: (session: Session, preview: InvitationPreview) => void | Promise<void>;
  /** Leaves an invitation that can't be used, for sign-in or the dashboard. */
  onLeave: () => void;
};

/**
 * Where an invitation link lands. It looks like sign-in: someone new picks a
 * name and password, someone with an account enters their password. Accepting
 * signs them in as the invited email and opens their workspaces.
 */
export function InvitationScreen(props: InvitationScreenProps) {
  return (
    <ToastProvider>
      <InvitationFlow {...props} />
    </ToastProvider>
  );
}

const incompleteLink: Unusable = {
  title: "This invitation link is incomplete",
  description: "Open the link from your invitation email again, or ask for a new invitation."
};

/** A refusal that trying again won't fix: the link was revoked, used, expired or withdrawn. */
function unusable(error: unknown): Unusable | undefined {
  if (!(error instanceof ApiRequestError) || error.kind === "network" || error.status === undefined) return undefined;
  if (error.status < 400 || error.status >= 500 || error.status === 408 || error.status === 429) return undefined;
  const title = error.code === "invitation_expired" ? "This invitation has expired"
    : error.code === "invitation_withdrawn" ? "This invitation was withdrawn"
    : "This invitation can’t be used";
  return { title, description: error.message };
}

type Field = "name" | "password";

/** A refusal about one of the form's fields: a wrong password, or a name or password the server won't take. */
function fieldError(error: unknown): { field: Field; message: string } | undefined {
  if (!(error instanceof ApiRequestError) || (error.status !== 401 && error.status !== 422)) return undefined;
  const field = (error.details as { field?: unknown } | undefined)?.field;
  return field === "name" || field === "password" ? { field, message: error.message } : undefined;
}

function roleWithArticle(role: InvitationPreview["role"]): string {
  return role === "admin" ? "an admin" : "an editor";
}

function InvitationFlow({ agency, onAccepted, onLeave, signedInAs, token }: InvitationScreenProps) {
  const [load, setLoad] = useState<Load>(() => (token ? { status: "loading" } : { status: "unusable", ...incompleteLink }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token) return;
    let current = true;
    agency.previewInvitation(token).then(
      (preview) => {
        if (current) setLoad({ status: "ready", preview });
      },
      (error: unknown) => {
        if (!current) return;
        const refusal = unusable(error);
        setLoad(refusal ? { status: "unusable", ...refusal } : { status: "error" });
      }
    );
    return () => {
      current = false;
    };
  }, [agency, attempt, token]);

  const gone = useCallback((refusal: Unusable) => setLoad({ status: "unusable", ...refusal }), []);

  if (load.status === "loading") return <LoginLoadingScreen label="Opening your invitation…" />;

  if (load.status === "ready") {
    return <AcceptForm agency={agency} onAccepted={onAccepted} onGone={gone} preview={load.preview} signedInAs={signedInAs} token={token} />;
  }

  const failedToLoad = load.status === "error";
  return (
    <AuthLayout labelledBy="invitation-heading">
      <h2 className="m-0 text-ui-lg font-semibold" id="invitation-heading">
        {failedToLoad ? "The invitation couldn’t load" : load.title}
      </h2>
      <p className="mb-6 mt-1.5 text-ui text-cms-muted">{failedToLoad ? RETRY_COPY : load.description}</p>
      {failedToLoad ? (
        <Button
          className="w-full"
          onClick={() => {
            setLoad({ status: "loading" });
            setAttempt((count) => count + 1);
          }}
          size="md"
          variant="primary"
        >
          Try again
        </Button>
      ) : (
        <Button className="w-full" onClick={onLeave} size="md" variant="normal">
          {signedInAs ? "Go to your workspaces" : "Go to sign in"}
        </Button>
      )}
    </AuthLayout>
  );
}

function AcceptForm({
  agency,
  onAccepted,
  onGone,
  preview,
  signedInAs,
  token
}: {
  agency: AgencyClient;
  onAccepted: InvitationScreenProps["onAccepted"];
  onGone: (refusal: Unusable) => void;
  preview: InvitationPreview;
  signedInAs?: string;
  token: string;
}) {
  const isNew = preview.account === "new";
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [busy, setBusy] = useState(false);
  const { failure, settled } = useActionToasts();

  async function accept() {
    setBusy(true);
    setErrors({});
    try {
      const session = await agency.acceptInvitation(token, isNew ? { name: name.trim(), password } : { password });
      settled(FAILED_TITLE);
      await onAccepted(session, preview);
    } catch (error) {
      const refusal = fieldError(error);
      const unusableNow = refusal ? undefined : unusable(error);
      if (refusal) setErrors({ [refusal.field]: refusal.message });
      else if (unusableNow) {
        settled(FAILED_TITLE);
        onGone(unusableNow);
      } else failure(FAILED_TITLE, () => void accept(), KEPT_COPY);
      setBusy(false);
    }
  }

  const invited = preview.invitedBy
    ? `${preview.invitedBy} invited you to join as ${roleWithArticle(preview.role)}.`
    : `You’re invited to join as ${roleWithArticle(preview.role)}.`;
  const next = isNew ? "Add your name and a password to accept." : "Enter the password for this email to accept.";
  const switching = signedInAs && signedInAs.toLowerCase() !== preview.email.toLowerCase() ? ` This signs you out of ${signedInAs}.` : "";

  return (
    <AuthLayout labelledBy="invitation-heading">
      <h2 className="m-0 text-ui-lg font-semibold" id="invitation-heading">Join {preview.joining}</h2>
      <p className="mb-6 mt-1.5 text-ui text-cms-muted">
        {invited} {next}
        {switching}
      </p>
      {/* Base UI validates required fields and focuses the first error on submit. */}
      <Form className="grid" onFormSubmit={() => void accept()}>
        {isNew ? (
          <FormField error={errors.name} label="Your name" messages={{ valueMissing: "Enter your name." }} required>
            <Input
              autoComplete="name"
              className={invalidFieldRing}
              onChange={(event) => setName(event.target.value)}
              required
              value={name}
            />
          </FormField>
        ) : null}
        <FormField label="Email">
          <Input
            autoComplete="username"
            className="text-cms-muted"
            readOnly
            trailing={<Lock aria-hidden="true" className="shrink-0 text-cms-subtle" size={12} />}
            value={preview.email}
          />
        </FormField>
        <FormField description={isNew ? `At least ${MIN_PASSWORD} characters.` : undefined} error={errors.password} label={isNew ? "Choose a password" : "Password"} messages={{ valueMissing: isNew ? "Choose a password." : "Enter your password.", tooShort: `Use at least ${MIN_PASSWORD} characters.` }} required>
          <Input
            autoComplete={isNew ? "new-password" : "current-password"}
            className={invalidFieldRing}
            minLength={isNew ? MIN_PASSWORD : undefined}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </FormField>
        <Button className="mt-2 w-full" disabled={busy} size="md" type="submit" variant="primary">
          {busy ? "Joining…" : isNew ? "Create account and join" : "Sign in and join"}
        </Button>
      </Form>
    </AuthLayout>
  );
}
