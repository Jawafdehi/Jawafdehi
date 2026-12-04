// Public sign-in for commenting on consultations — ANY Google account.
//
// Deliberately separate from ./oidc: that client sits in the staff-gated Zitadel
// project and refuses everyone without a grant. This one is the public-project SPA
// client (VITE_PUBLIC_OIDC_CLIENT_ID; JawafdehiAPI decides what a no-role user may
// do). It keeps its own storage prefix, so a public session never looks like a staff
// session to ./oidc-session's probe and never unlocks the admin UI.
//
// Bundle: oidc-client-ts is imported dynamically, and only when someone signs in or
// a stored public session exists (see hasPublicSession), like ./oidc-session.
import type { User, UserManager } from "oidc-client-ts";

import { OIDC_AUDIENCE, OIDC_AUTHORITY, OIDC_ORG_ID } from "./oidc-session";

// Defaults in code, like ./oidc-session's OIDC_CLIENT_ID: a public client with no
// secret (the id ships in the bundle anyway), from the zitadel stack's
// `jawafdehi_site_spa_client_id` output in jawafdehi-infra.
export const PUBLIC_OIDC_CLIENT_ID: string =
  import.meta.env.VITE_PUBLIC_OIDC_CLIENT_ID || "402399748230743441";
const STORE_PREFIX = "oidc.public.";
export const PUBLIC_OIDC_USER_STORAGE_KEY = `${STORE_PREFIX}user:${OIDC_AUTHORITY}:${PUBLIC_OIDC_CLIENT_ID}`;
export const PUBLIC_CALLBACK_PATH = "/consultations/callback";

export interface PublicUser {
  sub: string;
  name: string;
  accessToken: string;
}

/** Is public sign-in configured for this build? */
export const publicSignInEnabled = (): boolean => Boolean(PUBLIC_OIDC_CLIENT_ID);

/** A persisted public session, checked without loading the library. */
export function hasPublicSession(): boolean {
  if (typeof window === "undefined" || !publicSignInEnabled()) return false;
  try {
    return window.localStorage.getItem(PUBLIC_OIDC_USER_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

let manager: Promise<UserManager> | null = null;

function getManager(): Promise<UserManager> {
  manager ??= import("oidc-client-ts").then(({ UserManager, WebStorageStateStore }) => {
    const origin = window.location.origin;
    const scope = ["openid", "profile", "email", "offline_access"];
    if (OIDC_AUDIENCE) scope.push(`urn:zitadel:iam:org:project:id:${OIDC_AUDIENCE}:aud`);
    scope.push(`urn:zitadel:iam:org:id:${OIDC_ORG_ID}`);
    return new UserManager({
      authority: OIDC_AUTHORITY,
      client_id: PUBLIC_OIDC_CLIENT_ID,
      redirect_uri: `${origin}${PUBLIC_CALLBACK_PATH}`,
      post_logout_redirect_uri: `${origin}/consultations/`,
      response_type: "code",
      scope: scope.join(" "),
      loadUserInfo: true,
      userStore: new WebStorageStateStore({ store: window.localStorage, prefix: STORE_PREFIX }),
      stateStore: new WebStorageStateStore({ store: window.localStorage, prefix: STORE_PREFIX }),
      automaticSilentRenew: false,
    });
  });
  return manager;
}

function toPublicUser(user: User | null): PublicUser | null {
  if (!user || user.expired) return null;
  const p = user.profile;
  const name = String(p.name || [p.given_name, p.family_name].filter(Boolean).join(" ") || "");
  return { sub: String(p.sub), name, accessToken: user.access_token };
}

let renewal: Promise<User | null> | null = null;

/** The signed-in public user, renewing with the refresh token when needed. */
export async function getPublicUser(): Promise<PublicUser | null> {
  if (!hasPublicSession()) return null;
  const um = await getManager();
  const user = await um.getUser();
  if (user && !user.expired) return toPublicUser(user);
  if (!user?.refresh_token) return null;
  renewal ??= um.signinSilent().finally(() => {
    renewal = null;
  });
  try {
    return toPublicUser(await renewal);
  } catch {
    await um.removeUser();
    return null;
  }
}

/** Send the browser to sign in; `returnTo` is the in-app path to come back to. */
export async function signInPublic(returnTo: string): Promise<void> {
  const um = await getManager();
  await um.signinRedirect({ state: { returnTo } });
}

/** Finish the redirect; resolves the path to return to. */
export async function completePublicSignIn(): Promise<string> {
  const um = await getManager();
  const user = await um.signinRedirectCallback();
  const state = user.state as { returnTo?: unknown } | undefined;
  const returnTo = typeof state?.returnTo === "string" ? state.returnTo : "";
  // Only same-site paths: never let `state` send the user off-site.
  return returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/consultations/";
}

export async function signOutPublic(): Promise<void> {
  if (!hasPublicSession()) return;
  const um = await getManager();
  const user = await um.getUser();
  if (user?.refresh_token) {
    await um.revokeTokens(["refresh_token"]).catch(() => undefined);
  }
  await um.removeUser();
}
