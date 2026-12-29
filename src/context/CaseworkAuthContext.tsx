import React, { createContext, useContext, useMemo, useState } from "react";
import { useAuth } from "react-oidc-context";
import type { CaseworkUser } from "@/types/casework";
import { getUserManager } from "@/services/oidc";
import { isAdmin as rolesIsAdmin, isModerator as rolesIsModerator } from "@/lib/roles";
import {
  DEV_AUTH_ENABLED,
  getStoredDevUser,
  devLogin as devLoginRequest,
  devLogout as devLogoutRequest,
} from "@/services/dev-auth";

interface AuthContextValue {
  user: CaseworkUser | null;
  loading: boolean;
  error: string | null;
  // `returnTo` is the in-app path to land on after the OIDC round-trip. Pass
  // the page the user actually asked for (the login page captures it from the
  // router `from` state) — omitting it falls back to the current pathname,
  // which is the login page itself and would be discarded by the callback.
  // `account` is the one just used at /sign-in; the callback checks it got the same.
  // `choose` always shows the accounts.
  login: (returnTo?: string, account?: string, choose?: boolean) => void;
  logout: () => void;
  isAdmin: boolean;
  // True when the user holds admin OR moderator — the UI gate for privileged
  // actions (state transitions, moderation queue, regrade-all). The API is the
  // authorization authority; this only decides which controls the UI offers.
  isModerator: boolean;
  // DEV-ONLY: whether the username/password login form is available (VITE_DEV_AUTH).
  devAuthEnabled: boolean;
  // DEV-ONLY: authenticate with username/password (Django session). Throws on
  // bad credentials so the login form can surface the error.
  devLogin: (username: string, password: string) => Promise<void>;
}

const CaseworkAuthContext = createContext<AuthContextValue | null>(null);

// Build the portal user straight from the OIDC token claims. `roles` is the
// flattened roles array (role keys, lowercase); the API remains the
// authorization authority — this is only for the header / UI gating.
function toCaseworkUser(
  profile: Record<string, unknown> | undefined,
): CaseworkUser | null {
  if (!profile) return null;
  const roles = Array.isArray(profile.roles)
    ? (profile.roles as unknown[]).filter(
        (r): r is string => typeof r === "string",
      )
    : [];
  const username =
    (profile.email as string) ||
    (profile.preferred_username as string) ||
    (profile.name as string) ||
    "";
  // v3: prefer an explicit is_admin/is_superuser claim if the IdP emits one;
  // otherwise fall back to the `admin` role key (which the Zitadel token DOES
  // carry for a superuser — it's what drives is_superuser server-side).
  const is_admin =
    typeof profile.is_admin === "boolean"
      ? profile.is_admin
      : typeof profile.is_superuser === "boolean"
        ? profile.is_superuser
        : roles.includes("admin");
  return { username, roles, is_admin };
}
// NOTE: dev-login / me responses carry an explicit `is_admin` bool (a superuser
// has an empty `roles` list in v3), so the gates below read `user.is_admin`
// alongside `user.roles` — never infer admin-ness from `roles` alone.

export function CaseworkAuthProvider({ children }: { children: React.ReactNode }) {
  const auth = useAuth();

  // DEV-ONLY session user (username/password). Rehydrated from localStorage so a
  // reload stays logged in. When present it takes precedence over OIDC.
  const [devUser, setDevUser] = useState<CaseworkUser | null>(() =>
    getStoredDevUser(),
  );

  const oidcUser = useMemo(
    () => (auth.isAuthenticated ? toCaseworkUser(auth.user?.profile) : null),
    [auth.isAuthenticated, auth.user?.profile],
  );

  const user = devUser ?? oidcUser;
  const [signingOut, setSigningOut] = useState(false);

  const login = (returnTo?: string, account?: string, choose?: boolean) => {
    auth.signinRedirect({
      state: {
        next: returnTo ?? window.location.pathname + window.location.search,
        account,
      },
      // Replace, so that Back does not land on a page that sends them on again.
      redirectMethod: "replace",
      ...(choose && { prompt: "select_account" }),
    });
  };

  const devLogin = async (username: string, password: string) => {
    const u = await devLoginRequest(username, password);
    setDevUser(u);
  };

  const logout = () => {
    if (devUser) {
      // End the dev session and drop the local snapshot; stay in the SPA.
      devLogoutRequest().finally(() => {
        setDevUser(null);
        window.location.assign("/admin/login");
      });
      return;
    }
    // The stored user goes first and the redirect follows. Until then the admin
    // must not read "no user" as "ask to sign in", or it signs them back in.
    setSigningOut(true);
    // The reader pass too (shared computers). Never waited for: it must not hold up signing out.
    void fetch("/sign-out", { method: "POST", keepalive: true }).catch(() => undefined);
    getUserManager()
      .signoutRedirect({ redirectMethod: "replace" })
      .catch(() => window.location.replace("/admin/login"));
  };

  return (
    <CaseworkAuthContext.Provider
      value={{
        user,
        loading: auth.isLoading || signingOut,
        error: auth.error?.message ?? null,
        login,
        logout,
        isAdmin: rolesIsAdmin(user?.roles, user?.is_admin ?? false),
        isModerator: rolesIsModerator(user?.roles, user?.is_admin ?? false),
        devAuthEnabled: DEV_AUTH_ENABLED,
        devLogin,
      }}
    >
      {children}
    </CaseworkAuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCaseworkAuth() {
  const ctx = useContext(CaseworkAuthContext);
  if (!ctx) throw new Error("useCaseworkAuth must be used inside CaseworkAuthProvider");
  return ctx;
}
