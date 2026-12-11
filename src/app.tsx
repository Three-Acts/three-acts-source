import { useEffect, useState } from "react";
import type { InvitationPreview } from "@three-acts/authoring/agency";
import type { Session } from "@three-acts/sdk/auth";
import { useAuth } from "@three-acts/sdk/auth/react";
import { TooltipProvider } from "./components/atoms";
import type { ResolvedCmsBackend } from "./cms/resolve-backend";
import { invitationToken, WORKSPACES_PATH } from "./cms/workspace-paths";
import { ClientWorkspaces } from "./screens/client-workspaces";
import { InvitationScreen } from "./screens/invitation-screen";
import { LoginLoadingScreen, LoginScreen } from "./screens/login-screen";

export function App({ cms }: { cms: ResolvedCmsBackend }) {
  const { error, isLoading, signIn, signOut, status, user } = useAuth();
  // An invitation link opens its own screen, signed in or not.
  const [invitation, setInvitation] = useState(() => invitationToken(window.location));
  const [joined, setJoined] = useState<string>();

  // A link pasted into a tab that's already on /invitations only changes the fragment.
  useEffect(() => {
    const follow = () => setInvitation(invitationToken(window.location));
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  function leaveInvitation() {
    window.history.replaceState(null, "", WORKSPACES_PATH);
    setInvitation(undefined);
  }

  async function accepted(session: Session, preview: InvitationPreview) {
    // Someone else signed in on this browser hands over to the invited person.
    if (user && user.id !== session.user.id) await signOut().catch(() => undefined);
    cms.adoptSession(session);
    setJoined(preview.joining);
    leaveInvitation();
  }

  async function signOutAndForget() {
    setJoined(undefined);
    await signOut();
  }

  return (
    <TooltipProvider>
      {invitation !== undefined ? (
        <InvitationScreen agency={cms.agency} key={invitation} onAccepted={accepted} onLeave={leaveInvitation} signedInAs={user?.email} token={invitation} />
      ) : status === "initializing" ? (
        <LoginLoadingScreen />
      ) : user ? (
        <ClientWorkspaces cms={cms} initialNotice={joined ? { joined } : undefined} key={user.id} onSignOut={signOutAndForget} user={user} />
      ) : (
        <LoginScreen error={error} isLoading={isLoading} onSignIn={signIn} />
      )}
    </TooltipProvider>
  );
}
