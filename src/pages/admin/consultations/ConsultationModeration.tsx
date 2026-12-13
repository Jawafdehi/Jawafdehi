import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { isAxiosError } from "axios";

import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCaseworkAuth } from "@/context/CaseworkAuthContext";
import { loadAnalysis } from "@/lib/consultations/analysis";
import { nrnConsultationUrl } from "@/lib/nrn-redirect";
import { consultationsApi } from "@/services/consultations-api";
import { REJECT_REASONS, type CommentStatus, type ModerationComment, type RejectReason } from "@/types/consultation";
import "@/i18n/lazy/consultations";

const STATUSES: readonly CommentStatus[] = ["pending", "approved", "rejected"];

/**
 * /admin/consultations/:slug/moderation — approve or reject comments, export the
 * approved ones for the ministry. The API is the authority (moderator = superuser
 * or the content-staff role); the UI only hides the controls from others.
 */
export default function ConsultationModeration() {
  const { slug = "" } = useParams();
  const { t } = useTranslation();
  const { isModerator } = useCaseworkAuth();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<CommentStatus>("pending");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Issues: the listed problem each one is the same as ("" = a new issue).
  const [matches, setMatches] = useState<Record<number, string>>({});

  // The listed problems an issue can be matched to; none for a slug without an analysis.
  const { data: analysis } = useQuery({
    queryKey: ["consultation-analysis", slug],
    queryFn: () => loadAnalysis(slug),
    enabled: Boolean(slug) && isModerator,
    staleTime: Infinity,
  });

  const queueKey = ["consultation-moderation", slug, status] as const;
  const { data: comments = [], isLoading, isError, refetch } = useQuery({
    queryKey: queueKey,
    queryFn: () => consultationsApi.moderationQueue(slug, status),
    enabled: Boolean(slug) && isModerator,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["consultation-moderation", slug] });

  // Temporary switch: comments from people who are not signed in.
  const detailKey = ["consultation-admin-detail", slug] as const;
  const { data: detail } = useQuery({
    queryKey: detailKey,
    queryFn: () => consultationsApi.get(slug),
    enabled: Boolean(slug) && isModerator,
  });
  const [savingSwitch, setSavingSwitch] = useState(false);
  const setSignedOut = async (allow: boolean) => {
    setSavingSwitch(true);
    setMessage(null);
    try {
      await consultationsApi.setAllowSignedOutComments(slug, allow);
      await queryClient.invalidateQueries({ queryKey: detailKey });
    } catch {
      setMessage(t("consultations.admin.failed"));
    } finally {
      setSavingSwitch(false);
    }
  };

  const act = async (c: ModerationComment, action: "approve" | RejectReason) => {
    setBusyId(c.id);
    setMessage(null);
    try {
      if (action === "approve" && c.kind === "issue")
        await consultationsApi.approve(slug, c.id, matches[c.id] ?? c.problem_code ?? "");
      else if (action === "approve") await consultationsApi.approve(slug, c.id);
      else await consultationsApi.reject(slug, c.id, action);
    } catch (error) {
      const code = isAxiosError(error) ? error.response?.status : undefined;
      setMessage(code === 409 ? t("consultations.admin.conflict") : t("consultations.admin.failed"));
    } finally {
      setBusyId(null);
      void refresh();
    }
  };

  const exportCsv = async () => {
    setMessage(null);
    try {
      const blob = await consultationsApi.exportCsv(slug);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug}-comments.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setMessage(t("consultations.admin.failed"));
    }
  };

  if (!isModerator) {
    return <p className="p-6 text-sm text-muted-foreground">403</p>;
  }

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{t("consultations.admin.title")}</h1>
          <a href={nrnConsultationUrl(slug)} className="text-sm text-primary hover:underline">
            {slug}
          </a>
        </div>
        <Button type="button" variant="outline" onClick={() => void exportCsv()}>
          {t("consultations.admin.exportCsv")}
        </Button>
      </div>

      <p className="text-sm text-muted-foreground">{t("consultations.admin.policy")}</p>

      {detail && (
        <div className="flex items-start gap-3 rounded-lg border border-border p-4">
          {/* A native checkbox, not ui/switch + ui/label: those live in the entry
              chunk, and importing them from this lazy page adds exports to it,
              which the initial-payload budget has no room for. */}
          <input
            id="allow-signed-out"
            type="checkbox"
            role="switch"
            aria-checked={Boolean(detail.allow_signed_out_comments)}
            checked={Boolean(detail.allow_signed_out_comments)}
            disabled={savingSwitch}
            onChange={(e) => void setSignedOut(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-primary disabled:cursor-wait"
          />
          <div>
            <label htmlFor="allow-signed-out" className="text-sm font-medium">
              {t("consultations.admin.signedOutSwitch")}
            </label>
            <p className="text-xs text-muted-foreground">{t("consultations.admin.signedOutSwitchHint")}</p>
          </div>
        </div>
      )}

      <Tabs value={status} onValueChange={(v) => setStatus(v as CommentStatus)}>
        <TabsList>
          {STATUSES.map((s) => (
            <TabsTrigger key={s} value={s}>
              {t(`consultations.admin.tabs.${s}`)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div aria-live="polite">{message && <p className="text-sm text-destructive">{message}</p>}</div>

      {isError && (
        <div role="alert" className="space-y-2 rounded-md border border-destructive/40 p-4 text-sm">
          <p>{t("consultations.admin.queueFailed")}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            {t("consultations.admin.retry")}
          </Button>
        </div>
      )}
      {/* An empty queue is only claimed when the queue actually loaded. */}
      {!isLoading && !isError && comments.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("consultations.admin.empty")}</p>
      )}

      <ul className="space-y-3">
        {comments.map((c) => (
          <li key={c.id} className="rounded-lg border border-border p-4 text-sm" data-testid="moderation-item">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {c.kind === "issue" ? (
                <span className="rounded-full bg-primary/10 px-2 font-medium text-primary">{t("consultations.admin.issueTag")}</span>
              ) : (
                <span className="font-mono">{c.section ?? "—"}</span>
              )}
              {c.category && <span>{c.category}</span>}
              {c.affected && <span>{t(`consultations.issues.affected.${c.affected}`)}</span>}
              {c.problem_code && <span className="font-mono">= {c.problem_code}</span>}
              <span>{c.display_name || "—"}</span>
              {c.anonymous && <span>{t("consultations.admin.anonymousTag")}</span>}
              {c.city && <span>{c.city}</span>}
              {c.country && <span>{c.country}</span>}
              {c.contact_phone && (
                <a href={`tel:${c.contact_phone.replace(/[^\d+]/g, "")}`} className="text-primary hover:underline">
                  {c.contact_phone}
                </a>
              )}
              {c.contact_email && (
                <a href={`mailto:${c.contact_email}`} className="text-primary hover:underline">
                  {c.contact_email}
                </a>
              )}
              {!c.consent_forward && <span className="text-destructive">{t("consultations.admin.noConsent")}</span>}
              <span>{new Date(c.created_at).toLocaleString()}</span>
              {c.reject_reason && <span>{t(`consultations.admin.reasons.${c.reject_reason}`)}</span>}
            </div>
            {c.title && <p className="mt-2 font-semibold">{c.title}</p>}
            <p className="mt-2 whitespace-pre-line">{c.suggestion}</p>
            {c.justification && <p className="mt-2 whitespace-pre-line text-muted-foreground">{c.justification}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {c.kind === "issue" && c.status !== "approved" && (
                <label className="flex items-center gap-2 text-xs">
                  <span>{t("consultations.admin.sameAs")}</span>
                  <select
                    className="h-8 max-w-[16rem] rounded-md border border-input bg-background px-2"
                    disabled={busyId === c.id}
                    value={matches[c.id] ?? c.problem_code ?? ""}
                    onChange={(e) => setMatches((m) => ({ ...m, [c.id]: e.target.value }))}
                  >
                    <option value="">{t("consultations.admin.newIssue")}</option>
                    {(analysis?.problems ?? []).map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code} · {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {c.status !== "approved" && (
                <Button type="button" size="sm" disabled={busyId === c.id} onClick={() => void act(c, "approve")}>
                  {t("consultations.admin.approve")}
                </Button>
              )}
              {c.status !== "rejected" && (
                <label className="flex items-center gap-2 text-xs">
                  <span>{t("consultations.admin.rejectAs")}</span>
                  <select
                    aria-label={t("consultations.admin.reject")}
                    className="h-8 rounded-md border border-input bg-background px-2"
                    disabled={busyId === c.id}
                    value=""
                    onChange={(e) => e.target.value && void act(c, e.target.value as RejectReason)}
                  >
                    <option value="">—</option>
                    {REJECT_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {t(`consultations.admin.reasons.${r}`)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
