import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { isAxiosError } from "axios";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  COUNTRY_CODES,
  clearDraft,
  loadDraft,
  saveDraft,
  toPayload,
  validateComment,
  type CommentFormErrors,
} from "@/lib/consultations/comment-form";
import { consultationsApi } from "@/services/consultations-api";
import { publicSignInEnabled, signInPublic, type PublicUser } from "@/services/public-oidc";
import { ISSUE_AFFECTED, type CommentInput, type CommentKind, type ConsultationComment } from "@/types/consultation";

interface CommentFormProps {
  slug: string;
  section: string | null;
  user: PublicUser | null;
  /** Temporary: accept the comment without signing in (moderator switch on the API). */
  allowSignedOut?: boolean;
  getToken: () => Promise<string | null>;
  onSubmitted: (comment: ConsultationComment) => void;
  /** "issue": a problem the public faces (R13), with a title, group and who it affects. */
  kind?: CommentKind;
  /** Issues: the groups to file it under (the analysis categories); "other" is always offered. */
  categories?: readonly { code: string; label: string }[];
  /** Where sign-in comes back to. Default: the draft page at this section. */
  returnPath?: string;
  /** Issues: the group the form starts with (still changeable), e.g. when opened from a group. */
  defaultCategory?: string;
}

const empty = (kind: CommentKind, section: string | null, name: string, category = ""): CommentInput => ({
  ...(kind === "issue" ? { kind, title: "", category, affected: "" as const } : {}),
  section,
  display_name: name,
  anonymous: false,
  country: "",
  city: "",
  contact_phone: "",
  contact_email: "",
  suggestion: "",
  justification: "",
  consent_forward: false,
});

export function CommentForm({
  slug,
  section,
  user,
  allowSignedOut = false,
  getToken,
  onSubmitted,
  kind = "comment",
  categories = [],
  returnPath,
  defaultCategory = "",
}: Readonly<CommentFormProps>) {
  const { t, i18n } = useTranslation();
  const isIssue = kind === "issue";
  // Field ids, unique per form: the issues page can show two forms at once (page and side panel).
  const uid = useId();
  const fid = (name: string) => `cf${uid}${name}`;
  // Field labels: an issue asks what happens and what should change.
  const f = (key: string) => t(isIssue ? `consultations.issues.form.${key}` : `consultations.form.${key}`);
  const [input, setInput] = useState<CommentInput>(() => empty(kind, section, user?.name ?? "", defaultCategory));
  const [errors, setErrors] = useState<CommentFormErrors>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [serverError, setServerError] = useState<string | null>(null);
  // Honeypot: hidden from people, filled by form-filling bots; the API refuses it.
  const [website, setWebsite] = useState("");
  const [sentSignedOut, setSentSignedOut] = useState(false);

  // Restore a draft saved before the sign-in redirect, for this same section
  // (null = the whole document). Idempotent: the draft is only READ here and is
  // cleared after a successful submit, so a re-run (StrictMode, a late profile)
  // restores it again instead of losing it.
  useEffect(() => {
    const draft = loadDraft(slug, kind);
    setInput(draft && draft.section === section ? draft : empty(kind, section, "", defaultCategory));
    setErrors({});
    setStatus("idle");
    setServerError(null);
  }, [slug, section, kind, defaultCategory]);

  // The sign-in profile can arrive after the form opened: fill the name then,
  // without touching anything the person has typed.
  useEffect(() => {
    const name = user?.name;
    if (!name) return;
    setInput((prev) => (prev.anonymous || prev.display_name ? prev : { ...prev, display_name: name }));
  }, [user?.name]);

  const countryNames = useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([i18n.language === "ne" ? "ne" : "en"], { type: "region" });
    } catch {
      names = null;
    }
    return COUNTRY_CODES.map((code) => ({ code, name: names?.of(code) ?? code }));
  }, [i18n.language]);

  const set = <K extends keyof CommentInput>(key: K, value: CommentInput[K]) =>
    setInput((prev) => ({ ...prev, [key]: value }));

  const signIn = () => {
    saveDraft(slug, input);
    const hash = section ? `#s-${section}` : "";
    void signInPublic(returnPath ?? `/consultations/${slug}/${hash}`);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validateComment(input);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setStatus("sending");
    setServerError(null);
    try {
      let token: string | null = null;
      if (user) {
        token = await getToken();
        if (!token) {
          signIn();
          return;
        }
      }
      const comment = await consultationsApi.createComment(slug, toPayload(input), token, website);
      clearDraft(slug, kind);
      setSentSignedOut(!user);
      setStatus("sent");
      setInput(empty(kind, section, user?.name ?? "", defaultCategory));
      onSubmitted(comment);
    } catch (error) {
      setStatus("error");
      const code = isAxiosError(error) ? error.response?.status : undefined;
      if (code === 409) setServerError(t("consultations.form.closed"));
      else if (code === 429) setServerError(t("consultations.form.rateLimited"));
      else if (code === 401) {
        // Signed out and the switch has since been turned off: sign in instead.
        if (user || publicSignInEnabled()) signIn();
        else setServerError(t("consultations.signInUnavailable"));
      } else setServerError(t("consultations.form.failed"));
    }
  };

  if (!user && !allowSignedOut) {
    return (
      <div className="rounded-lg border border-border p-4 text-sm">
        {publicSignInEnabled() ? (
          <Button type="button" onClick={signIn} className="w-full">
            {isIssue ? t("consultations.issues.form.signIn") : t("consultations.signInToComment")}
          </Button>
        ) : (
          <p className="text-muted-foreground">{t("consultations.signInUnavailable")}</p>
        )}
      </div>
    );
  }

  const err = (key: keyof CommentInput) =>
    errors[key] ? (
      <p id={fid(`${key}-err`)} className="mt-1 text-sm text-destructive">
        {t(`consultations.form.errors.${errors[key]}`)}
      </p>
    ) : null;

  return (
    <form
      onSubmit={submit}
      noValidate
      className="space-y-4"
      aria-label={isIssue ? t("consultations.issues.form.label") : t("consultations.commentOnSection")}
    >
      {!user && (
        <p className="text-xs text-muted-foreground">
          {f("signedOutNote")}
          {publicSignInEnabled() && (
            <>
              {" "}
              <button type="button" onClick={signIn} className="text-primary underline-offset-2 hover:underline">
                {t("consultations.signInToComment")}
              </button>
            </>
          )}
        </p>
      )}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor={fid("website")}>Website</label>
        <input
          id={fid("website")}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>
      {isIssue && (
        <div>
          <Label htmlFor={fid("title")}>{f("title")}</Label>
          <p className="text-xs text-muted-foreground">{f("titleHint")}</p>
          <Input
            id={fid("title")}
            value={input.title ?? ""}
            maxLength={200}
            onChange={(e) => set("title", e.target.value)}
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? fid("title-err") : undefined}
            className="mt-1"
          />
          {err("title")}
        </div>
      )}
      <div>
        <Label htmlFor={fid("suggestion")}>{f("suggestion")}</Label>
        <p className="text-xs text-muted-foreground">{f("suggestionHint")}</p>
        <Textarea
          id={fid("suggestion")}
          rows={5}
          value={input.suggestion}
          onChange={(e) => set("suggestion", e.target.value)}
          aria-invalid={Boolean(errors.suggestion)}
          aria-describedby={errors.suggestion ? fid("suggestion-err") : undefined}
          className="mt-1"
        />
        {err("suggestion")}
      </div>

      <div>
        <Label htmlFor={fid("justification")}>{f("justification")}</Label>
        <p className="text-xs text-muted-foreground">{f("justificationHint")}</p>
        <Textarea
          id={fid("justification")}
          rows={3}
          value={input.justification}
          onChange={(e) => set("justification", e.target.value)}
          aria-invalid={Boolean(errors.justification)}
          className="mt-1"
        />
        {err("justification")}
      </div>

      {isIssue && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor={fid("category")}>{f("category")}</Label>
            <select
              id={fid("category")}
              value={input.category ?? ""}
              onChange={(e) => set("category", e.target.value)}
              className="font-input mt-1 h-10 w-full rounded-md border border-input bg-background px-3"
            >
              <option value="">{f("categoryNone")}</option>
              {categories.map(({ code, label }) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
              <option value="other">{f("categoryOther")}</option>
            </select>
          </div>
          <div>
            <Label htmlFor={fid("affected")}>{f("affected")}</Label>
            <select
              id={fid("affected")}
              value={input.affected ?? ""}
              onChange={(e) => set("affected", e.target.value as CommentInput["affected"])}
              className="font-input mt-1 h-10 w-full rounded-md border border-input bg-background px-3"
            >
              <option value="">{f("affectedNone")}</option>
              {ISSUE_AFFECTED.map((a) => (
                <option key={a} value={a}>
                  {t(`consultations.issues.affected.${a}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-start gap-2">
          <Checkbox id={fid("anonymous")} checked={input.anonymous} onCheckedChange={(v) => set("anonymous", v === true)} />
          <div>
            <Label htmlFor={fid("anonymous")}>{f("anonymous")}</Label>
            <p className="text-xs text-muted-foreground">{f("anonymousHint")}</p>
          </div>
        </div>
        {!input.anonymous && (
          <div>
            <Label htmlFor={fid("name")}>{t("consultations.form.name")}</Label>
            <Input
              id={fid("name")}
              value={input.display_name}
              maxLength={120}
              onChange={(e) => set("display_name", e.target.value)}
              aria-invalid={Boolean(errors.display_name)}
              className="mt-1"
            />
            {err("display_name")}
          </div>
        )}
      </div>

      <div>
        <Label htmlFor={fid("country")}>{t("consultations.form.country")}</Label>
        <select
          id={fid("country")}
          value={input.country}
          onChange={(e) => set("country", e.target.value)}
          className="font-input mt-1 h-10 w-full rounded-md border border-input bg-background px-3"
        >
          <option value="">{t("consultations.form.countryNone")}</option>
          {countryNames.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <Label htmlFor={fid("city")}>{t("consultations.form.city")}</Label>
        <Input
          id={fid("city")}
          value={input.city ?? ""}
          maxLength={100}
          autoComplete="address-level2"
          onChange={(e) => set("city", e.target.value)}
          aria-invalid={Boolean(errors.city)}
          aria-describedby={errors.city ? fid("city-err") : undefined}
          className="mt-1"
        />
        {err("city")}
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">{t("consultations.form.contactLegend")}</legend>
        <p className="text-xs text-muted-foreground">{t("consultations.form.contactHint")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor={fid("phone")}>{t("consultations.form.phone")}</Label>
            <Input
              id={fid("phone")}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={input.contact_phone ?? ""}
              maxLength={30}
              placeholder="+977 98XXXXXXXX"
              onChange={(e) => set("contact_phone", e.target.value)}
              aria-invalid={Boolean(errors.contact_phone)}
              aria-describedby={errors.contact_phone ? fid("contact_phone-err") : undefined}
              className="mt-1"
            />
            {err("contact_phone")}
          </div>
          <div>
            <Label htmlFor={fid("email")}>{t("consultations.form.email")}</Label>
            <Input
              id={fid("email")}
              type="email"
              autoComplete="email"
              value={input.contact_email ?? ""}
              maxLength={254}
              onChange={(e) => set("contact_email", e.target.value)}
              aria-invalid={Boolean(errors.contact_email)}
              aria-describedby={errors.contact_email ? fid("contact_email-err") : undefined}
              className="mt-1"
            />
            {err("contact_email")}
          </div>
        </div>
      </fieldset>

      <div>
        <div className="flex items-start gap-2">
          <Checkbox
            id={fid("consent")}
            checked={input.consent_forward}
            onCheckedChange={(v) => set("consent_forward", v === true)}
            aria-invalid={Boolean(errors.consent_forward)}
          />
          <Label htmlFor={fid("consent")} className="font-normal leading-snug">
            {f("consent")}
          </Label>
        </div>
        {err("consent_forward")}
      </div>

      <Button type="submit" disabled={status === "sending"} className="w-full">
        {status === "sending" ? t("consultations.form.submitting") : t("consultations.form.submit")}
      </Button>
      <div aria-live="polite">
        {status === "sent" && (
          <p className="text-sm text-foreground">
            {f("submitted")}
            {sentSignedOut && <> {f("submittedSignedOut")}</>}
          </p>
        )}
        {serverError && <p className="text-sm text-destructive">{serverError}</p>}
      </div>
    </form>
  );
}
