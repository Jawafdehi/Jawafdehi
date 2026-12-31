import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "react-oidc-context";
import { isAdminPath, staffNext } from "@/lib/safe-next";
import { useCaseworkAuth } from "@/context/CaseworkAuthContext";
import { FormError } from "@/components/admin/FormError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ClipboardCheck, Loader2 } from "@/components/icons";

// Not the page people sign in on: that is /sign-in, answered by the Worker. This one
// starts the staff sign-in when the Worker sends someone here (`#start=<account>&next=`),
// shows what went wrong with it, and is where signing out ends. Dev login keeps its form.
const CaseworkLogin = () => {
  const { login, loading, error, user, devAuthEnabled, devLogin } =
    useCaseworkAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const accountId = useAuth().user?.profile.sub;
  const fromWorker = new URLSearchParams(location.hash.slice(1));
  const account = fromWorker.get("start");
  const choose = fromWorker.has("choose");
  // The page asked for: from the Worker, or from AdminShell under dev login.
  // It becomes the OIDC `state`, so the callback can go back there.
  const returnTo = staffNext(
    fromWorker.get("next") ||
      (location.state as { from?: string } | null)?.from,
    window.location.origin,
  );
  // Signed in at /sign-in with another account than the one stored here.
  const otherAccount = Boolean(user && account && accountId && account !== accountId);
  const starting = account !== null && !error && (!user || otherAccount);
  const started = useRef(false);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [devError, setDevError] = useState<string | null>(null);
  const [devBusy, setDevBusy] = useState(false);

  useEffect(() => {
    if (loading || started.current) return;
    if (starting) {
      started.current = true;
      login(returnTo, account || undefined, choose);
    } else if (user) {
      // Already signed in: go on. Outside /admin the Worker may own the path, so load it.
      if (isAdminPath(returnTo)) navigate(returnTo, { replace: true });
      else window.location.replace(returnTo);
    }
  }, [loading, starting, account, choose, user, login, navigate, returnTo]);

  const handleSignIn = () => {
    login(returnTo);
  };

  const handleDevLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setDevError(null);
    setDevBusy(true);
    try {
      await devLogin(username.trim(), password);
      navigate(returnTo, { replace: true });
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response
        ?.status;
      setDevError(
        status === 401
          ? t("admin.login.invalidCredentials")
          : t("admin.login.loginFailed"),
      );
    } finally {
      setDevBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary-surface to-navy-light px-4">
      <div className="w-full max-w-sm bg-card rounded-2xl shadow-2xl p-8 space-y-6">
        <div className="text-center space-y-1">
          <div className="flex justify-center mb-3">
            <div className="h-12 w-12 rounded-xl bg-primary-surface/10 flex items-center justify-center">
              <ClipboardCheck className="h-6 w-6 text-primary" />
            </div>
          </div>
          <h1 className="text-2xl font-bold text-foreground">
            {t(
              devAuthEnabled || error
                ? "admin.login.title"
                : starting || loading || user
                  ? "admin.login.signingIn"
                  : "admin.login.signedOut",
            )}
          </h1>
        </div>

        <div className="space-y-4">
          {/* The library's own message is for developers. */}
          <FormError message={error && !devAuthEnabled ? t("admin.login.failed") : error} />

          {devAuthEnabled ? (
            <Button
              onClick={handleSignIn}
              variant="default"
              className="w-full"
              disabled={loading}
            >
              {loading ? t("admin.login.signingIn") : t("admin.login.ssoButton")}
            </Button>
          ) : starting || loading || user ? null : (
            <Button asChild className="h-11 w-full">
              {/* Always asks which account, so signing out is not undone by one tap. */}
              <a href="/sign-in?choose=1">{t("admin.login.signIn")}</a>
            </Button>
          )}

          {/* DEV-ONLY: username/password form, shown only when VITE_DEV_AUTH is
              set. Uses the SAME credentials as the Django admin. Hidden entirely
              in production builds, where auth is SSO-only. */}
          {devAuthEnabled && (
            <>
              <div className="flex items-center gap-2 pt-1">
                <div className="h-px flex-1 bg-secondary" />
                <span className="text-xs uppercase tracking-wide text-muted-foreground">
                  {t("admin.login.devDivider")}
                </span>
                <div className="h-px flex-1 bg-secondary" />
              </div>

              <form onSubmit={handleDevLogin} className="space-y-3">
                <FormError message={devError} />
                <div className="space-y-1">
                  <Label htmlFor="dev-username" className="text-xs">
                    {t("admin.login.username")}
                  </Label>
                  <Input
                    id="dev-username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    placeholder="admin"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="dev-password" className="text-xs">
                    {t("admin.login.password")}
                  </Label>
                  <Input
                    id="dev-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder="••••••"
                  />
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  className="w-full"
                  disabled={devBusy || !username.trim() || !password}
                >
                  {devBusy ? (
                    <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                  ) : null}
                  {t("admin.login.devSubmit")}
                </Button>
                <p className="text-xs text-muted-foreground text-center">
                  {t("admin.login.devNote")}
                </p>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default CaseworkLogin;
