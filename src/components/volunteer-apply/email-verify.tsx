import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, Mail, ShieldCheck } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { COPY, type Copy, type Lang } from "@/components/volunteer-apply/copy";
import { sendEmailCode, verifyEmailCode, VolunteerApiError } from "@/components/volunteer-apply/api";
import { saveVerification } from "@/components/volunteer-apply/verification";
import { Field } from "@/components/volunteer-apply/field";
import { INVALID_RING, LangCtx, REQUIRED, useCopy } from "@/components/volunteer-apply/shared";

function OtpInput({
  value,
  onChange,
  disabled,
  invalid,
}: Readonly<{ value: string; onChange: (v: string) => void; disabled?: boolean; invalid?: boolean }>) {
  const { c } = useCopy();
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");
  useEffect(() => {
    refs.current[0]?.focus();
  }, []);
  const put = (from: number, raw: string) => {
    const incoming = raw.replace(/\D/g, "");
    if (!incoming) return;
    // Typing over one box keeps the digits after it; a paste fills from `from`.
    const next = (value.slice(0, from) + incoming + value.slice(from + incoming.length)).slice(0, 6);
    onChange(next);
    refs.current[Math.min(from + incoming.length, 5)]?.focus();
  };
  return (
    <div className="flex gap-2 sm:gap-3" role="group" aria-label={c.codeLabel}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          id={i === 0 ? "code" : undefined}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={c.digit(i + 1)}
          maxLength={6}
          disabled={disabled}
          value={d}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => put(i, e.target.value)}
          onPaste={(e) => {
            e.preventDefault();
            put(0, e.clipboardData.getData("text"));
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !d && i > 0) {
              onChange(value.slice(0, i - 1));
              refs.current[i - 1]?.focus();
            } else if (e.key === "Backspace") {
              onChange(value.slice(0, i));
            }
          }}
          className={cn(
            "font-input h-12 w-10 min-w-0 rounded-xl border bg-background text-center text-xl font-semibold text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-14 sm:w-12 sm:text-2xl",
            invalid ? INVALID_RING : d ? "border-primary/50" : "border-input",
          )}
        />
      ))}
    </div>
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function errorText(c: Copy, e: unknown) {
  const key = e instanceof VolunteerApiError ? e.key : "network";
  return (c.otpErrors as Record<string, string>)[key] ?? c.otpErrors.network;
}

function EmailStep({
  email,
  setEmail,
  onVerified,
}: Readonly<{
  email: string;
  setEmail: (v: string) => void;
  onVerified: (token: string) => void;
}>) {
  const { c, lang } = useCopy();
  const [stage, setStage] = useState<"enter" | "code">("enter");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const address = email.trim().toLowerCase();

  const send = async () => {
    if (!address) {
      setError(REQUIRED);
      return;
    }
    if (!EMAIL.test(address)) {
      setError(c.emailInvalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { devCode } = await sendEmailCode(address, lang);
      if (devCode) console.info(`[volunteer-apply] dev email code: ${devCode}`);
      setStage("code");
      setCooldown(60);
      setCode("");
    } catch (e) {
      setError(errorText(c, e));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value = code) => {
    setBusy(true);
    setError(null);
    try {
      const { token } = await verifyEmailCode(address, value);
      onVerified(token);
    } catch (e) {
      setError(errorText(c, e));
      setBusy(false);
    }
  };

  return (
    <div>
      <DialogHeader className="mb-6 space-y-2 text-left">
        <DialogTitle className="font-home-display text-xl leading-tight text-primary sm:text-2xl md:text-3xl [:root[lang=ne]_&]:leading-snug">
          {c.emailTitle}
        </DialogTitle>
        <DialogDescription className="text-sm leading-6 text-muted-foreground sm:text-[15px] sm:leading-7">
          {c.emailLede}
        </DialogDescription>
      </DialogHeader>

      {stage === "enter" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="space-y-5"
        >
          <Field label={c.email} htmlFor="verify-email" error={error ?? undefined} required>
            <input
              id="verify-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              maxLength={254}
              aria-required="true"
              aria-invalid={error ? true : undefined}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError(null);
              }}
              className={cn(
                "font-input h-12 w-full max-w-sm rounded-full border border-input bg-background px-5 text-base text-primary outline-none transition-[box-shadow,border-color] placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring",
                error && INVALID_RING,
              )}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" size="lg" disabled={busy} className="w-full gap-2 rounded-full sm:w-auto">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
              {c.sendCode}
            </Button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
          className="space-y-5"
        >
          <div className="flex items-center gap-3 rounded-xl bg-muted/60 p-4 text-sm text-primary">
            <Mail className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              {c.codeSentTo} <strong className="break-all">{address}</strong>.{" "}
              <button
                type="button"
                className="underline underline-offset-4"
                onClick={() => {
                  setStage("enter");
                  setError(null);
                }}
              >
                {c.changeEmail}
              </button>
            </span>
          </div>

          <Field label={c.codeLabel} htmlFor="code" error={error ?? undefined}>
            <OtpInput
              value={code}
              disabled={busy}
              invalid={Boolean(error)}
              onChange={(v) => {
                setCode(v);
                setError(null);
                if (v.length === 6) void verify(v);
              }}
            />
          </Field>

          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" size="lg" disabled={busy || code.length !== 6} className="gap-2 rounded-full">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {c.verify}
            </Button>
            <button
              type="button"
              disabled={cooldown > 0 || busy}
              onClick={() => void send()}
              className="text-sm text-muted-foreground underline-offset-4 enabled:hover:text-primary enabled:hover:underline disabled:opacity-60"
            >
              {cooldown > 0 ? c.resendIn(cooldown) : c.resend}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function VerifyEmailDialog({
  open,
  onOpenChange,
  onVerified,
}: Readonly<{ open: boolean; onOpenChange: (open: boolean) => void; onVerified: () => void }>) {
  const { i18n } = useTranslation();
  const lang: Lang = i18n.language?.startsWith("ne") ? "ne" : "en";
  const ctx = useMemo(() => ({ c: COPY[lang], lang }), [lang]);
  const [email, setEmail] = useState("");

  return (
    <LangCtx.Provider value={ctx}>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overflow-x-hidden rounded-3xl p-6 sm:rounded-3xl md:p-8 [&>*]:min-w-0">
          <EmailStep
            email={email}
            setEmail={setEmail}
            onVerified={(token) => {
              saveVerification({ email: email.trim().toLowerCase(), token });
              onVerified();
            }}
          />
        </DialogContent>
      </Dialog>
    </LangCtx.Provider>
  );
}
