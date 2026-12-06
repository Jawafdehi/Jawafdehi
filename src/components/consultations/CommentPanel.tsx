import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { consultationsApi } from "@/services/consultations-api";
import type { PublicUser } from "@/services/public-oidc";
import type { ConsultationComment, ConsultationSection } from "@/types/consultation";

import { CommentForm } from "./CommentForm";

/** `null` section = the draft as a whole. */
export type PanelTarget = { section: ConsultationSection | null } | null;

interface CommentPanelProps {
  slug: string;
  target: PanelTarget;
  accepting: boolean;
  /** Temporary: the form is open to people who are not signed in. */
  allowSignedOut?: boolean;
  user: PublicUser | null;
  getToken: () => Promise<string | null>;
  onSignOut: () => void;
  onClose: () => void;
}

const commentsKey = (slug: string, section: string, sub: string | undefined) =>
  ["consultation-comments", slug, section, sub ?? "anon"] as const;

export function CommentPanel({
  slug,
  target,
  accepting,
  allowSignedOut = false,
  user,
  getToken,
  onSignOut,
  onClose,
}: Readonly<CommentPanelProps>) {
  const { t, i18n } = useTranslation();
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const section = target?.section ?? null;
  const filter = section ? section.anchor : "_document";

  const { data: comments = [], isLoading } = useQuery({
    queryKey: commentsKey(slug, filter, user?.sub),
    queryFn: async () => consultationsApi.comments(slug, filter, user ? await getToken() : null),
    enabled: target !== null,
  });

  const countryName = (code: string) => {
    if (!code) return "";
    try {
      return new Intl.DisplayNames([i18n.language === "ne" ? "ne" : "en"], { type: "region" }).of(code) ?? code;
    } catch {
      return code;
    }
  };

  const byline = (c: ConsultationComment) => {
    const country = countryName(c.country);
    if (c.anonymous) return country ? t("consultations.anonymousFrom", { country }) : t("consultations.anonymous");
    return [c.display_name, c.city, country].filter(Boolean).join(", ");
  };

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["consultation-comments", slug] });

  const withdraw = async (c: ConsultationComment) => {
    const token = await getToken();
    if (!token) return;
    await consultationsApi.deleteComment(slug, c.id, token).catch(() => undefined);
    void refresh();
  };

  return (
    <Sheet open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side={isMobile ? "bottom" : "right"} className={isMobile ? "max-h-[88vh]" : "w-full sm:max-w-md"}>
        <SheetHeader>
          <SheetTitle>{t("consultations.panelTitle")}</SheetTitle>
          <SheetDescription>{section ? section.ref : t("consultations.wholeDocument")}</SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-6">
          <ul className="space-y-3" aria-busy={isLoading}>
            {!isLoading && comments.length === 0 && (
              <li className="text-sm text-muted-foreground">{t("consultations.noComments")}</li>
            )}
            {comments.map((c) => (
              <li key={c.id} className="rounded-lg border border-border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{byline(c)}</span>
                  {c.mine && c.status !== "approved" && (
                    <span className="rounded-full bg-muted px-2 py-0.5">
                      {c.status === "pending" ? t("consultations.awaitingReview") : t("consultations.rejected")}
                    </span>
                  )}
                </div>
                <p className="mt-2 whitespace-pre-line">{c.suggestion}</p>
                {c.justification && (
                  <p className="mt-2 whitespace-pre-line text-muted-foreground">
                    <span className="font-medium">{t("consultations.justification")}: </span>
                    {c.justification}
                  </p>
                )}
                {c.mine && c.status === "pending" && (
                  <button
                    type="button"
                    onClick={() => void withdraw(c)}
                    className="mt-2 text-xs text-primary underline-offset-2 hover:underline"
                  >
                    {t("consultations.withdraw")}
                  </button>
                )}
              </li>
            ))}
          </ul>

          {accepting ? (
            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-xs text-muted-foreground">{t("consultations.moderationPolicy")}</p>
              {user && (
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{t("consultations.signedInAs", { name: user.name || "—" })}</span>
                  <button type="button" onClick={onSignOut} className="text-primary hover:underline">
                    {t("consultations.signOut")}
                  </button>
                </div>
              )}
              <CommentForm
                slug={slug}
                section={section?.anchor ?? null}
                user={user}
                allowSignedOut={allowSignedOut}
                getToken={getToken}
                onSubmitted={() => void refresh()}
              />
            </div>
          ) : (
            <p className="border-t border-border pt-4 text-sm text-muted-foreground">
              {t("consultations.form.closed")}
            </p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
