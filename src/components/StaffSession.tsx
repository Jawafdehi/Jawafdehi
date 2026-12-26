import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { hasStoredOidcSession } from "@/services/oidc-session";

const CLASS =
  "rounded transition-colors hover:text-[var(--footer-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The footer's staff sign-in link, or the signed-in account and "Sign out".
 *
 * Uses the admin panel's own client and callback, which already returns to the
 * path in `state`. The OIDC library loads only on a click or when a session is
 * stored. It decides nothing about access: the API does.
 */
export function StaffSession() {
  const { t } = useTranslation();
  const location = useLocation();
  // Null on the server and on first paint, so hydration matches.
  const [account, setAccount] = useState<string | null>(null);

  // Per path, because the footer can stay mounted through the sign-in callback.
  useEffect(() => {
    if (!hasStoredOidcSession()) {
      setAccount(null);
      return;
    }
    let live = true;
    import("@/services/oidc")
      .then(async ({ getAccessToken, getUserManager }) => {
        // Renews an expired token first; null means the session is over.
        const user = (await getAccessToken()) ? await getUserManager().getUser() : null;
        if (live) setAccount(user ? String(user.profile.name || user.profile.email || user.profile.sub) : null);
      })
      .catch(() => live && setAccount(null));
    return () => {
      live = false;
    };
  }, [location.pathname]);

  async function go(action: "in" | "out") {
    try {
      const um = (await import("@/services/oidc")).getUserManager();
      if (action === "out") await um.signoutRedirect();
      else await um.signinRedirect({ state: location.pathname + location.search + location.hash });
    } catch {
      toast.error(t("footer.signInFailed"));
    }
  }

  if (!account) {
    return (
      <button type="button" className={CLASS} onClick={() => go("in")}>
        {t("footer.staffSignIn")}
      </button>
    );
  }
  return (
    <>
      <span className="min-w-0 break-words" data-testid="footer-account">{account}</span>
      <button type="button" className={CLASS} onClick={() => go("out")}>
        {t("footer.signOut")}
      </button>
    </>
  );
}
