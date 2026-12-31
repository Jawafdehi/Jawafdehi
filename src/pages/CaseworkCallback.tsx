import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "react-oidc-context";
import { isAdminPath, staffNext } from "@/lib/safe-next";

const CaseworkCallback = () => {
  const auth = useAuth();
  const navigate = useNavigate();
  const asked = useRef(false);
  // Captured once: react-oidc-context strips ?code after processing, so we can't
  // re-read it on later renders. Distinguishes "mid sign-in" from a stray visit.
  const [hadAuthParams] = useState(() =>
    new URLSearchParams(window.location.search).has("code"),
  );

  useEffect(() => {
    if (auth.isLoading) return;
    if (auth.isAuthenticated) {
      // Saved by `login`: the page asked for, and the account used at /sign-in.
      const { next, account } = (auth.user?.state ?? {}) as { next?: unknown; account?: unknown };
      if (account && account !== auth.user?.profile.sub) {
        // Two accounts are signed in at Zitadel and it took the other one. Ask, once:
        // without `account` in the state, whatever they choose now is accepted.
        if (auth.error) {
          // Zitadel could not be reached. Not /admin/login: it would go on with the wrong account.
          window.location.replace(`/sign-in?${new URLSearchParams({ choose: "1", next: staffNext(next, window.location.origin) })}`);
          return;
        }
        if (asked.current) return;
        asked.current = true;
        void auth.signinRedirect({ state: { next }, prompt: "select_account", redirectMethod: "replace" });
        return;
      }
      // The dashboard when no page was asked for.
      const dest = staffNext(next, window.location.origin);
      // Outside /admin the Worker may own the path, so load it.
      if (isAdminPath(dest)) navigate(dest, { replace: true });
      else window.location.replace(dest);
    } else if (auth.error || !hadAuthParams) {
      // A real sign-in failure, or a stray visit with no pending sign-in. Don't
      // bounce during the brief window where the sign-in is still settling.
      navigate("/admin/login", { replace: true });
    }
  }, [
    auth,
    hadAuthParams,
    navigate,
  ]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary-surface to-navy-light px-4">
      <div className="w-full max-w-sm bg-card rounded-2xl shadow-2xl p-8 space-y-6">
        <div className="text-center space-y-2">
          <p className="text-foreground">
            {auth.error ? "Sign-in failed. Redirecting…" : "Signing you in…"}
          </p>
        </div>
      </div>
    </div>
  );
};

export default CaseworkCallback;
