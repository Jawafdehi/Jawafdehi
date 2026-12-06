import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { isAxiosError } from "axios";

import { DocumentPreviewDialog } from "@/components/DocumentPreviewDialog";
import { Seo } from "@/components/Seo";
import { CommentPanel, type PanelTarget } from "@/components/consultations/CommentPanel";
import { ConsultationNav } from "@/components/consultations/ConsultationNav";
import { ParticipationStats } from "@/components/consultations/ParticipationStats";
import { SectionView } from "@/components/consultations/SectionView";
import { FileText, MessageSquare } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { usePublicUser } from "@/hooks/use-public-user";
import { loadDraft } from "@/lib/consultations/comment-form";
import { anchorFromHash, buildSectionTree, daysLeft, sectionDomId } from "@/lib/consultations/section-tree";
import { shareImageForPath } from "@/lib/consultations/share-cards";
import { consultationsApi } from "@/services/consultations-api";
import { formatBSString } from "@/utils/bs-calendar";
import { SITE_URL } from "@/utils/seo";
import { toNepaliDigits } from "@/utils/name-summary";
import "@/i18n/lazy/consultations";

/**
 * /consultations/:slug — a draft law put up for public comment.
 * Spec: jawafdehi-meta docs/2026-12-03-public-consultation/.
 */
export default function ConsultationDetail() {
  const { slug = "" } = useParams();
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const isNe = i18n.language !== "en";
  const { user, token, signOut } = usePublicUser();

  const { data, isLoading, error } = useQuery({
    queryKey: ["consultation", slug],
    queryFn: () => consultationsApi.get(slug),
    enabled: Boolean(slug),
  });

  const tree = useMemo(() => buildSectionTree(data?.sections ?? []), [data?.sections]);
  const sectionsByAnchor = useMemo(() => new Map((data?.sections ?? []).map((s) => [s.anchor, s])), [data?.sections]);

  const [target, setTarget] = useState<PanelTarget>(null);
  const [originalPage, setOriginalPage] = useState<number | null>(null);
  const activeAnchor = target?.section?.anchor ?? anchorFromHash(location.hash);

  // A deep link (#s-<anchor>) scrolls to its section.
  useEffect(() => {
    if (!data) return;
    const anchor = anchorFromHash(location.hash);
    if (!anchor) return;
    document.getElementById(sectionDomId(anchor))?.scrollIntoView({ block: "start" });
  }, [data, location.hash]);

  // Back from sign-in with a comment in progress: reopen the panel it was written
  // in, from the saved draft itself, so a whole-document comment (no hash) comes
  // back too.
  useEffect(() => {
    if (!data) return;
    const draft = loadDraft(slug);
    if (!draft) return;
    const section = draft.section ? sectionsByAnchor.get(draft.section) : null;
    if (section === undefined) return; // the section is gone; leave the draft be
    setTarget({ section });
  }, [data, sectionsByAnchor, slug]);

  const openComments = useCallback(
    (anchor: string | null) => {
      const section = anchor ? (sectionsByAnchor.get(anchor) ?? null) : null;
      setTarget({ section });
      if (anchor) navigate({ hash: sectionDomId(anchor) }, { replace: true });
    },
    [navigate, sectionsByAnchor],
  );

  if (isLoading) {
    return (
      <main className="layout-container space-y-4 py-10">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  if (error || !data) {
    const missing = isAxiosError(error) && error.response?.status === 404;
    return (
      <main className="layout-container py-10">
        <EmptyState
          kind={missing ? "notFound" : "couldNotLoad"}
          headingLevel="h1"
          title={missing ? t("consultations.notFound") : t("consultations.loadFailed")}
        />
      </main>
    );
  }

  const title = (!isNe && data.title_en) || data.title_ne;
  const issuer = (!isNe && data.issuer_en) || data.issuer_ne;
  const summary = (!isNe && data.summary_en) || data.summary_ne;
  const left = daysLeft(data.deadline);
  const num = (n: number) => (isNe ? toNepaliDigits(n) : String(n));
  const deadlineLabel = (isNe && formatBSString(data.deadline_bs)) || data.deadline;
  const noticeLabel = (isNe && formatBSString(data.notice_date_bs)) || data.notice_date_bs;
  const accepting = data.status === "open";

  return (
    <main className="bg-background pb-16">
      <Seo
        title={`${title} — Jawafdehi`}
        description={(summary || title).slice(0, 300)}
        canonicalUrl={`${SITE_URL}/consultations/${data.slug}/`}
        language={i18n.language}
        {...shareImageForPath(`consultations/${data.slug}`)}
      />

      <header className="border-b border-border bg-muted/30">
        <div className="layout-container max-w-4xl space-y-4 py-8 md:py-12">
          <ConsultationNav slug={data.slug} current="draft" />
          <p className="text-sm text-muted-foreground">
            {t("consultations.issuedBy")}: {issuer}
          </p>
          <h1 className="text-2xl font-semibold leading-tight md:text-3xl">{title}</h1>
          {summary && <p className="text-[15px] leading-7 text-muted-foreground">{summary}</p>}
          <ParticipationStats consultation={data} formatNumber={num} />

          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">{t("consultations.noticeDate")}</dt>
              <dd className="font-medium">{noticeLabel}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("consultations.deadline")}</dt>
              <dd className="font-medium">{deadlineLabel}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                {accepting ? t("consultations.statusOpen") : t("consultations.statusClosed")}
              </dt>
              <dd className="font-medium">
                {left > 0 && t("consultations.daysLeft", { count: left, n: num(left) })}
                {left === 0 && t("consultations.lastDay")}
              </dd>
            </div>
          </dl>

          {left >= 0 && (
            <p className="rounded-lg border border-border bg-background p-3 text-sm">
              {t("consultations.submissionNote", { to: data.official_submit_to })}
            </p>
          )}
          {left < 0 && accepting && (
            <p role="status" className="rounded-lg border border-border bg-alert p-3 text-sm text-alert-foreground">
              {t("consultations.pastDeadline", { date: deadlineLabel })}
            </p>
          )}
          {!accepting && (
            <p role="status" className="rounded-lg border border-border bg-muted p-3 text-sm">
              {t("consultations.closedBanner")}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {data.original_pdf_url || !data.official_notice_url ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setOriginalPage(1)}
                disabled={!data.original_pdf_url}
                title={data.original_pdf_url ? undefined : t("consultations.originalUnavailable")}
              >
                <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
                {t("consultations.viewOriginal")}
              </Button>
            ) : (
              // No copy we can show yet (the archive withholds an upload until it is
              // redacted): send readers to the issuer's own notice instead.
              <Button asChild variant="outline">
                <a href={data.official_notice_url} target="_blank" rel="noopener noreferrer">
                  <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t("consultations.viewOriginal")}
                </a>
              </Button>
            )}
            <Button type="button" onClick={() => openComments(null)}>
              <MessageSquare className="mr-2 h-4 w-4" aria-hidden="true" />
              {t("consultations.commentOnWhole")}
              {data.document_comment_count > 0 && ` (${num(data.document_comment_count)})`}
            </Button>
          </div>
        </div>
      </header>

      <div className="layout-container max-w-4xl space-y-2 py-8">
        {tree.map((node) => (
          <SectionView
            key={node.anchor}
            node={node}
            activeAnchor={activeAnchor}
            onComment={openComments}
            onViewOriginal={data.original_pdf_url ? setOriginalPage : undefined}
            formatNumber={num}
          />
        ))}
      </div>

      <CommentPanel
        slug={slug}
        target={target}
        accepting={accepting}
        allowSignedOut={Boolean(data.allow_signed_out_comments)}
        user={user}
        getToken={token}
        onSignOut={() => void signOut()}
        onClose={() => setTarget(null)}
      />

      {data.original_pdf_url && (
        <DocumentPreviewDialog
          open={originalPage !== null}
          onOpenChange={(open) => !open && setOriginalPage(null)}
          initialPage={originalPage ?? 1}
          document={{ title: t("consultations.originalTitle"), type: "pdf", url: data.original_pdf_url }}
        />
      )}
    </main>
  );
}
