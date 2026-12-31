import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { hasStoredOidcSession } from "@/services/oidc-session";

// Here, not in the locale files: those load on every page and are at the budget.
const COPY = {
  en: { signIn: "Staff sign in", signOut: "Sign out", outFailed: "Sign-out didn't finish, so you may still be signed in. Please try again." },
  ne: { signIn: "कर्मचारी साइन इन", signOut: "साइन आउट", outFailed: "साइन आउट पूरा भएन, तपाईं अझै साइन इन हुन सक्नुहुन्छ। फेरि प्रयास गर्नुहोस्।" },
};

const CLASS =
  "rounded transition-colors hover:text-[var(--footer-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The footer's staff sign-in link, or the signed-in account and "Sign out".
 *
 * Signing in is the site's one /sign-in page, which comes back here. The OIDC
 * library loads only when a session is stored. It decides nothing about access:
 * the API does.
 */
export function StaffSession() {
  const { i18n } = useTranslation();
  const copy = COPY[i18n.language?.startsWith("ne") ? "ne" : "en"];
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

  async function signOut() {
    // The reader pass too, as in CaseworkAuthContext. Never waited for.
    void fetch("/sign-out", { method: "POST", keepalive: true }).catch(() => undefined);
    try {
      await (await import("@/services/oidc")).getUserManager().signoutRedirect();
    } catch {
      toast.error(copy.outFailed);
    }
  }

  if (!account) {
    return (
      // A full page load, not a router link: the Worker answers /sign-in.
      <a href={`/sign-in?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`} className={CLASS}>
        {copy.signIn}
      </a>
    );
  }
  return (
    <>
      <span className="min-w-0 break-words" data-testid="footer-account">{account}</span>
      <button type="button" className={CLASS} onClick={() => void signOut()}>
        {copy.signOut}
      </button>
    </>
  );
}
