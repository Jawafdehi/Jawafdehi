import { useTranslation } from "react-i18next";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import type { PublicUser } from "@/services/public-oidc";
import type { ConsultationComment } from "@/types/consultation";

import { CommentForm } from "./CommentForm";

interface AddIssuePanelProps {
  slug: string;
  /** The group the issue is being added to; null = the panel is closed. */
  category: { code: string; label: string } | null;
  /** Every group, for the form's topic picker. */
  categories: readonly { code: string; label: string }[];
  /** Public issues already filed under this group (approved, or the reader's own). */
  issues: readonly ConsultationComment[];
  accepting: boolean;
  allowSignedOut?: boolean;
  user: PublicUser | null;
  getToken: () => Promise<string | null>;
  byline: (c: ConsultationComment) => string;
  returnPath: string;
  onSignOut: () => void;
  onSubmitted: () => void;
  onClose: () => void;
}

/**
 * The side panel for adding an issue to one group of the issues page, like the
 * comment panel on the draft page: what the public already raised there, then
 * the form, with the group chosen.
 */
export function AddIssuePanel({
  slug,
  category,
  categories,
  issues,
  accepting,
  allowSignedOut = false,
  user,
  getToken,
  byline,
  returnPath,
  onSignOut,
  onSubmitted,
  onClose,
}: Readonly<AddIssuePanelProps>) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const L = (k: string) => t(`consultations.issues.${k}`);

  return (
    <Sheet open={category !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={(isMobile ? "max-h-[88vh]" : "w-full sm:max-w-md") + " overflow-y-auto"}
      >
        <SheetHeader>
          <SheetTitle>{L("addTitle")}</SheetTitle>
          <SheetDescription>{category?.label}</SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-6">
          {issues.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-medium">{L("panelExisting")}</h3>
              <ul className="space-y-3">
                {issues.map((c) => (
                  <li key={c.id} className="rounded-lg border border-border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>{byline(c)}</span>
                      {c.mine && c.status !== "approved" && (
                        <span className="rounded-full bg-muted px-2 py-0.5">
                          {c.status === "pending" ? t("consultations.awaitingReview") : t("consultations.rejected")}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 font-medium">{c.title}</p>
                    <p className="mt-1 whitespace-pre-line text-muted-foreground">{c.suggestion}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {accepting ? (
            <div className={"space-y-3" + (issues.length > 0 ? " border-t border-border pt-4" : "")}>
              <p className="text-sm text-muted-foreground">{L("panelIntro")}</p>
              <p className="text-xs text-muted-foreground">{t("consultations.moderationPolicy")}</p>
              {user && (
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{t("consultations.signedInAs", { name: user.name || "—" })}</span>
                  <button type="button" onClick={onSignOut} className="text-primary hover:underline">
                    {t("consultations.signOut")}
                  </button>
                </div>
              )}
              {category && (
                <CommentForm
                  slug={slug}
                  section={null}
                  kind="issue"
                  categories={categories}
                  defaultCategory={category.code}
                  returnPath={returnPath}
                  user={user}
                  allowSignedOut={allowSignedOut}
                  getToken={getToken}
                  onSubmitted={onSubmitted}
                />
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t("consultations.form.closed")}</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
