import type { AuthClient, AuthUser, Session, SignInCredentials, SignUpInput } from "@three-acts/sdk/auth";
import { canSignIn, findPerson } from "@three-acts/authoring/agency";
import { mockAgencyDocument, mockSignIn } from "../cms/mock-agency";

const STORAGE_KEY = "three-acts:mock-session";

function storage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** The stored session, while its sample person can still sign in. */
function storedSession(): Session | null {
  try {
    const session = JSON.parse(storage()?.getItem(STORAGE_KEY) ?? "null") as Session | null;
    const doc = mockAgencyDocument();
    const person = session?.user && findPerson(doc, session.user.id);
    return person && canSignIn(doc, person.id) ? { ...session, user: { ...session.user, name: person.name } } : null;
  } catch {
    return null;
  }
}

/**
 * Zero-backend `AuthClient` for `VITE_CMS_BACKEND=mock`. Sign in as one of
 * the sample agency's people (cameron@studio.example is the owner,
 * hannah@cedarhouse.example a client admin, daniel@cedarhouse.example a
 * client editor) with any password. The session lasts for this tab, so
 * moving between the dashboard and a site keeps you signed in.
 */
export type MockAuthClient = AuthClient & {
  /** Signs in with a session the mock agency issued, e.g. on accepting an invitation. */
  adopt(session: Session): void;
};

export function createMockAuthClient(): MockAuthClient {
  let session: Session | null = null;
  const listeners = new Set<() => void>();

  function set(next: Session | null) {
    session = next;
    try {
      if (next) storage()?.setItem(STORAGE_KEY, JSON.stringify(next));
      else storage()?.removeItem(STORAGE_KEY);
    } catch {
      // Blocked storage: the session still lasts until the next reload.
    }
    for (const listener of listeners) listener();
  }

  async function signIn({ email, password }: SignInCredentials): Promise<AuthUser> {
    if (!email.trim() || !password.trim()) throw new Error("Enter your email and password.");
    set(mockSignIn(email));
    return (session as Session).user;
  }

  async function signUp(input: SignUpInput): Promise<AuthUser> {
    return signIn({ email: input.email, password: input.password });
  }

  async function signOut(): Promise<void> {
    set(null);
  }

  async function restore(): Promise<AuthUser | null> {
    session = storedSession();
    return session?.user ?? null;
  }

  return {
    signIn,
    signUp,
    signOut,
    restore,
    adopt: set,
    getAccessToken: () => session?.token ?? null,
    getUser: () => session?.user ?? null,
    getSession: () => session,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}

export const mockAuthClient: MockAuthClient = createMockAuthClient();
