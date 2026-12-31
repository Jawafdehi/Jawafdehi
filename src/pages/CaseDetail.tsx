import { Helmet } from "react-helmet-async";
import { type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useNavigate, Link, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useRecordQuery } from "@/hooks/useRecordQuery";
import { Seo } from "@/components/Seo";
import { FloatingShareSidebar } from "@/components/FloatingShareSidebar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Reveal } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import {
  AlertTriangle,
  ArrowLeft,
  AlertCircle,
  SquarePen,
} from "@/components/icons";
import { CaseDetailBanner } from "@/components/case-detail/case-detail-banner";
import { CaseSeriesBanner } from "@/components/series/CaseSeriesBanner";
import { CaseContactStrip } from "@/components/case-detail/case-contact-strip";
import { CaseDisclaimerBanner } from "@/components/case-detail/case-disclaimer-banner";
import { CaseOverviewSection } from "@/components/case-detail/case-overview-section";
import { CaseSectionJumpNav, type CaseJumpSection } from "@/components/case-detail/case-section-jump-nav";
import { MissingDetailsSection } from "@/components/case-detail/missing-details-section";
import { NotesSection } from "@/components/case-detail/notes-section";
import { CaseByline } from "@/components/case-detail/case-byline";
import { CaseStageDates } from "@/components/case-detail/case-stage-dates";
import { caseStages } from "@/utils/case-stages";
import { accusedAppeal, outcomeForum } from "@/utils/appeal-verdict";
import { useIsLoggedIn } from "@/hooks/use-is-logged-in";
import { CaseTimelineSection } from "@/components/case-detail/case-timeline-section";
import { MobileShareExpander } from "@/components/case-detail/mobile-share-expander";
import { CourtCasesSection } from "@/components/case-detail/court-cases-section";
import { CaseRelatedCases } from "@/components/case-detail/case-related-cases";
import { EvidenceSection } from "@/components/case-detail/evidence-section";
import { InvolvedPartiesSection } from "@/components/case-detail/involved-parties-section";
import { KeyAllegationsSection } from "@/components/case-detail/key-allegations-section";
import { getCaseById, getCaseByCourtRef } from "@/services/jds-api";
import { API_BASE_URL } from "@/services/http";
import { getCourtCase } from "@/services/datalake-api";
import { caseBindToEntity } from "@/services/entity-adapters";
import type { CourtCase, JawafEntity } from "@/types/jds";
import type { Entity } from "@/types/entity";
import { useQueries } from "@tanstack/react-query";
import { caseMetaDescription, caseMetaTitle, caseShareImage, SITE_URL, SOCIAL_IMAGE_URL } from "@/utils/seo";
import { caseJsonLd } from "@/utils/case-jsonld";
import { getSubjectEntities } from "@/utils/case-entities";
import { ReportCaseDialog } from "@/components/ReportCaseDialog";
import { DisqusComments } from "@/components/DisqusComments";
import { CLOSED_SITE } from "@/lib/telemetry";
import { JAWAFDEHI_WHATSAPP_NUMBER, JAWAFDEHI_EMAIL } from "@/config/constants";
import { translateDynamicText } from "@/lib/translate-dynamic-content";
import { trackEvent } from "@/utils/analytics";
import { entityPath } from "@/lib/entity-links";
import { formatBigo } from "@/utils/number";
import { resolveLegacyCaseSlug } from "@/utils/legacyCaseMap";
import { isCourtCaseRef } from "@/utils/courtCaseRef";
import { isAiGenerated } from "@/utils/ai-generated";
import { useIsMobile } from "@/hooks/use-mobile";
import { toast } from "sonner";
import "@/styles/print.css";
import { casePath } from "@/lib/case-links";
import { isCaseWithdrawnError, retryCaseQuery } from "@/lib/case-withdrawn";

function getGroupedEntities(entities: JawafEntity[]) {
  // Case entities are keyed on their NES @id IRI (the backend no longer returns
  // a numeric id). Fall back to display_name so id-less binds still dedupe.
  const seen = new Set<string>();
  return entities.reduce((groups, entity) => {
    const key = entity.nes_id ?? entity.display_name ?? "";
    if ((key && seen.has(key)) || entity.type === "location") return groups;

    if (key) seen.add(key);
    const type = entity.type || "unknown";

    if (!groups[type]) groups[type] = [];
    groups[type].push(entity);

    return groups;
  }, {} as Record<string, JawafEntity[]>);
}

const CaseDetail = () => {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.language;
  const { id } = useParams();
  const navigate = useNavigate();
  // The public case page renders outside the admin auth providers; this reads any
  // persisted session so a logged-in caseworker sees an "Edit case" link up top.
  const isLoggedIn = useIsLoggedIn();
  const trackedCaseIdRef = useRef<string | null>(null);
  const isMobile = useIsMobile();
  const [activeSection, setActiveSection] = useState("allegations");
  const [isShareOpen, setIsShareOpen] = useState(false);

  // Legacy /case/<numeric> URLs: resolve to canonical slug and replace.
  // Mirrors worker.ts behaviour for environments without the Cloudflare edge
  // (local dev, preview deploys, direct hits that bypass the worker).
  const legacyTargetSlug = resolveLegacyCaseSlug(id);

  // /case/<court-ref> URLs (e.g. /case/081-CR-0116): resolved via the by-court-ref
  // API, then replaced with the canonical slug below once the case loads.
  const isCourtRef = isCourtCaseRef(id);

  // ⚠️ This key is a contract with the edge renderer, not a local detail:
  // src/entry-server.tsx seeds the case under ["case", slug] and the server-
  // rendered page reads it back here. Any extra element — even one that is
  // always null in production — is a different key, so the read misses, the
  // page renders its skeleton, and <Seo> never fires. That is exactly what a
  // DEV-only `?data=` switch did between #465 and this commit: 2,847 case pages
  // served crawlers an empty <title>. Do not add to this key.
  const { data: caseData, isLoading, isError, error: caseError } = useRecordQuery({
    queryKey: ["case", id],
    queryFn: () => (isCourtRef ? getCaseByCourtRef(id!) : getCaseById(id!)),
    enabled: id != null && legacyTargetSlug == null,
    staleTime: 5 * 60 * 1000,
    // A 404 or 410 is the API's answer, not a blip: show it without a retry.
    retry: retryCaseQuery,
  });
  // A withdrawn case (published once, then closed) answers 410: say so, rather
  // than the generic "could not load" (the Worker serves the page as 410 Gone).
  const isWithdrawn = isError && isCaseWithdrawnError(caseError);

  // BB-38: follow the canonical slug once the case loads. The API 301-redirects
  // stale/old slugs to the current one and `fetch` follows the redirect
  // transparently, so `caseData.slug` is always canonical. When it differs from
  // the route param — a stale slug, a legacy numeric id, or a /case/<court-ref>
  // URL — replace the URL so the user lands on /case/<current-slug> without
  // adding a history entry. Guarded to only fire when the slug is truthy and
  // actually different, which prevents redirect loops once the URL is canonical.
  //
  // Slash-terminated to match canonicalUrl below and the edge's own 301s: the
  // page is pre-rendered to /case/<slug>/index.html, so the slashless form 307s.
  // The loop guard still holds — the route param is the slug either way, so the
  // next run compares equal.
  useEffect(() => {
    const canonicalSlug = caseData?.slug;
    if (canonicalSlug && canonicalSlug !== id) {
      navigate(casePath(canonicalSlug), { replace: true });
    }
  }, [caseData?.slug, id, navigate]);

  // Subject entities: accused for CORRUPTION cases, else any named (non-location)
  // entity so cases without an accused (e.g. TAX_EVASION) still name a subject.
  const bannerEntities = getSubjectEntities(caseData?.entities, (e) => e.type);
  const accusedCount = bannerEntities.length;
  const BANNER_ACCUSED_LIMIT = 5;
  const collapsedAccused = accusedCount > BANNER_ACCUSED_LIMIT;
  const visibleAccusedEntities = collapsedAccused ? bannerEntities.slice(0, BANNER_ACCUSED_LIMIT) : bannerEntities;
  const hiddenAccusedCount = accusedCount - visibleAccusedEntities.length;

  const courtCaseQueries = useQueries({
    queries: (caseData?.court_cases ?? []).map((courtCaseId) => ({
      queryKey: ["court-case", courtCaseId],
      queryFn: () => getCourtCase(courtCaseId),
      staleTime: 10 * 60 * 1000,
      retry: false,
    })),
  });

  useEffect(() => {
    const loadedCaseId = caseData?.id?.toString();
    const canonicalSlug = caseData?.slug;

    if (!id || !loadedCaseId || !canonicalSlug || isError) {
      return;
    }

    // Only fire once we're on the case's canonical slug URL. This skips the
    // brief pre-canonical render for legacy /case/<numeric>, /case/<court-ref>,
    // and stale-slug URLs (the effect re-runs after navigate() lands on the
    // canonical slug). The previous guard compared the *numeric* caseData.id to
    // the *slug* route param — once cases moved to slug URLs those never matched,
    // so case_view silently stopped firing (0 events for ~2 months).
    if (canonicalSlug !== id || trackedCaseIdRef.current === loadedCaseId) {
      return;
    }

    trackEvent("case_view", { case_id: loadedCaseId, slug: `/case/${canonicalSlug}` });
    trackedCaseIdRef.current = loadedCaseId;
  }, [id, caseData?.id, caseData?.slug, isError]);

  // Party identity comes from the case payload itself. This used to be one
  // `GET /api/entities/<iri>` per party — 255 of them on the widest case, each
  // opening its own Postgres connection against a ceiling of 100, which is what
  // exhausted it and served intermittent 500s for nine days (COE 2026-09-29).
  // The detail payload now carries `name`/`image` on every bind.
  //
  // Memoized on the binds, not on `caseData`: this object is a prop to the party
  // cards and the banner, so rebuilding it every render would hand them a new
  // reference each time.
  const resolvedEntities = useMemo<Record<string, Entity>>(() => {
    const out: Record<string, Entity> = {};
    for (const bind of caseData?.entities ?? []) {
      const entity = caseBindToEntity(bind);
      if (entity && bind.nes_id) out[bind.nes_id] = entity;
    }
    return out;
  }, [caseData?.entities]);

  const groupedEntities = caseData ? getGroupedEntities(caseData.entities) : {};

  const hasInvolvedParties = Object.keys(groupedEntities).length > 0;
  // Each accused's card asks for its own appeal; see `accusedAppeal` for who gets one.
  const appealFor = (entity: JawafEntity) =>
    caseData
      ? accusedAppeal(
          entity,
          caseData.entities,
          caseData.dates,
          caseData.appeal_verdicts,
          caseData.appeal_parties,
          currentLang,
        )
      : null;
  // Sections with nothing in them are left out, heading and jump link alike,
  // like the others below. Most CIAA-sourced cases have no curated allegations
  // yet, and a heading followed by "उपलब्ध छैन" on ~70% of case pages is the same
  // empty boilerplate repeated thousands of times, for readers and crawlers both.
  const keyAllegations = (caseData?.key_allegations ?? []).filter((a) => typeof a === "string" && a.trim() !== "");
  const hasAllegations = keyAllegations.length > 0;
  const hasOverview = Boolean(caseData?.description?.trim());
  const hasTimeline = (caseData?.timeline || []).length > 0;
  const hasCourtCases = (caseData?.court_cases ?? []).length > 0;
  const hasEvidence = (caseData?.evidence ?? []).length > 0;
  const hasMissingDetails = Boolean(caseData?.missing_details);
  const hasNotes = Boolean(caseData?.notes);

  const jumpSections = useMemo<CaseJumpSection[]>(() => {
    const sections: Array<CaseJumpSection | false> = [
      hasAllegations && { id: "allegations", label: t("caseDetail.allegations") },
      hasInvolvedParties && { id: "parties-involved", label: t("caseDetail.partiesInvolved") },
      hasTimeline && { id: "timeline", label: t("caseDetail.timeline") },
      hasOverview && { id: "overview", label: t("caseDetail.overview") },
      hasCourtCases && { id: "court-case", label: t("caseDetail.courtUpdates", "Court updates") },
      hasEvidence && { id: "evidence", label: t("caseDetail.evidence") },
      hasMissingDetails && { id: "missing-details", label: t("caseDetail.missingDetails") },
      hasNotes && { id: "notes", label: t("caseDetail.notes") },
    ];

    return sections.filter((section): section is CaseJumpSection => Boolean(section));
  }, [
    hasAllegations,
    hasCourtCases,
    hasEvidence,
    hasInvolvedParties,
    hasMissingDetails,
    hasNotes,
    hasOverview,
    hasTimeline,
    t,
  ]);

  useEffect(() => {
    if (!caseData || jumpSections.length === 0) return;

    setActiveSection((currentSection) =>
      jumpSections.some((section) => section.id === currentSection) ? currentSection : jumpSections[0].id
    );

    const sectionElements = jumpSections
      .map((section) => document.getElementById(section.id))
      .filter((element): element is HTMLElement => Boolean(element));

    if (sectionElements.length === 0) return;

    let animationFrame = 0;

    const updateActiveSection = () => {
      animationFrame = 0;

      const readingLine = window.innerHeight * 0.5;
      let currentSectionId = sectionElements[0].id;

      for (const element of sectionElements) {
        if (element.getBoundingClientRect().top <= readingLine) {
          currentSectionId = element.id;
        } else {
          break;
        }
      }

      const isAtPageBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8;
      if (isAtPageBottom) {
        currentSectionId = sectionElements[sectionElements.length - 1].id;
      }

      setActiveSection((currentSection) =>
        currentSection === currentSectionId ? currentSection : currentSectionId
      );
    };

    const scheduleUpdate = () => {
      if (animationFrame) return;
      animationFrame = window.requestAnimationFrame(updateActiveSection);
    };

    updateActiveSection();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);

    return () => {
      if (animationFrame) window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [caseData, jumpSections]);

  const handleJumpToSection = (sectionId: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();

    const target = document.getElementById(sectionId);
    if (!target) return;

    setActiveSection(sectionId);
    target.scrollIntoView({ behavior: "smooth", block: "start" });
    // Route the scroll-spy hash through React Router (replace, no new entry) so
    // it resolves against the current route rather than the document <base
    // href="/">. A raw window.history.replaceState("#id") would rewrite the path
    // to "/#id" and desync the back-stack, sending Back to the wrong page.
    navigate(`#${sectionId}`, { replace: true });
  };

  const handleBannerShare = async () => {
    if (!caseData) return;

    const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
    if (isDesktop) {
      setIsShareOpen(true);
      return;
    }

    const shareData = {
      title: caseData.title,
      text: metaDescription,
      url: canonicalUrl,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(canonicalUrl);
      toast.success(t("share.linkCopied"));
    } catch (error) {
      console.error("Failed to copy:", error);
      toast.error(t("share.copyFailed"));
    }
  };

  // Legacy /case/<numeric> URLs: replace with the canonical slug. This must
  // happen after all hooks have run so we don't violate rules-of-hooks.
  if (legacyTargetSlug) {
    return <Navigate to={casePath(legacyTargetSlug)} replace />;
  }

  if (isLoading) {
    // The shape of the page to come, block for block: the full-width banner,
    // the trail, the pills and a title as wide as the banner, the actions,
    // then the facts card with its byline column — so nothing jumps when the
    // case arrives.
    return (
      <div className="flex min-h-screen flex-col overflow-x-clip bg-background" aria-busy="true">
        <div className="layout-container pt-6 md:pt-8 lg:pl-24 min-[1536px]:pl-8">
          <Skeleton className="aspect-[1400/788] w-full rounded-[24px]" />
        </div>
        <div className="layout-container pt-8 md:pt-10 lg:pl-24 min-[1536px]:pl-8">
          <Skeleton className="h-4 w-48" />
          <div className="mt-6 flex gap-2">
            <Skeleton className="h-7 w-24 rounded-full" />
            <Skeleton className="h-7 w-28 rounded-full" />
            <Skeleton className="h-7 w-20 rounded-full" />
          </div>
          <Skeleton className="mt-5 h-10 w-full rounded-xl" />
          <Skeleton className="mt-3 h-10 w-2/3 rounded-xl" />
          <div className="mt-7 flex gap-3">
            <Skeleton className="h-11 w-56 rounded-full" />
            <Skeleton className="h-11 w-32 rounded-full" />
          </div>
        </div>
        <div className="layout-container mt-10 md:mt-12 lg:pl-24 min-[1536px]:pl-8">
          <div className="grid gap-8 rounded-[24px] border border-border/70 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_300px] lg:p-8">
            <div className="space-y-4">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="mt-6 h-16 w-full rounded-xl" />
            </div>
            <div className="space-y-3">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-11 w-full rounded-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isError || !caseData) {
    return (
      <div className="flex min-h-screen flex-col overflow-x-clip bg-background">
        {/* Unmounting the record's own head leaves its title in the tab. */}
        <Helmet><title>Jawafdehi</title></Helmet>
        <div className="layout-container flex-1">
          <EmptyState fullHeight headingLevel="h1"
            kind={isError && !isWithdrawn ? "couldNotLoad" : "notFound"}
            title={
              isWithdrawn
                ? t("caseDetail.withdrawn", "This case has been withdrawn")
                : isError
                  ? t("caseDetail.failedToLoad")
                  : t("caseDetail.notFound")
            }
            description={
              isWithdrawn
                ? t("caseDetail.withdrawnLine", "It was removed from the public archive. Search the archive for related cases.")
                : isError
                  ? t("caseDetail.failedToLoadLine", "Something went wrong on our side. Please try again in a moment.")
                  : t("caseDetail.notFoundLine", "It may have been moved or the link may be mistyped. Search the archive for it.")
            }
            actions={
              <Link
                to="/search/?type=case"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-muted px-5 text-[15px] text-primary transition-[transform,background-color] duration-150 ease-out hover:bg-primary/[0.08] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {t("caseDetail.backToCases")}
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  const canonicalCaseSlug = caseData.slug || id;
  // Trailing slash, because #415 made this page pre-rendered: it is written to
  // /case/<slug>/index.html and the edge 307s the slashless form, so naming the
  // slashless URL here pointed rel=canonical at a redirect on all 463 pages.
  // Kept in step with worker.ts, which renders this same head at the edge.
  const canonicalUrl = `${SITE_URL}/case/${canonicalCaseSlug}/`;
  // Shared with worker.ts, which serves this page's metadata for any case
  // published since the last build — the two chains used to end differently, so
  // the same case got a description or not depending on build timing.
  //
  // Also what the three share surfaces below send. They used to take a variant
  // that stopped at the full description, so for the 379 cases that have none
  // the native share sheet, the sidebar and the mobile expander all offered an
  // empty string.
  const metaDescription = caseMetaDescription(caseData);
  // Shared with worker.ts: the title, plus the lead court number when the title
  // lacks it. See caseMetaTitle.
  const metaTitle = caseMetaTitle(caseData);
  // Shared with worker.ts: the composed share card for a published case, its
  // own picture otherwise. See caseShareImage.
  const shareImage = caseShareImage(caseData, "https://portal.jawafdehi.org");
  // Escaped as material-meta.ts does: a title or a name is data we do not
  // control, and `</script>` in it must not be able to end the element.
  const structured = caseJsonLd(caseData, {
    canonicalUrl,
    description: metaDescription,
    imageUrl: shareImage.photoUrl || SOCIAL_IMAGE_URL,
  });
  const structuredData = structured
    ? JSON.stringify(structured).replace(/</g, "\\u003c")
    : null;

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-background">
      <Seo
        title={metaTitle}
        description={metaDescription}
        canonicalUrl={canonicalUrl}
        type="article"
        imageUrl={shareImage.imageUrl}
        imageWidth={shareImage.imageWidth}
        imageHeight={shareImage.imageHeight}
        imageAlt={caseData.title}
        publishedTime={caseData.created_at}
        modifiedTime={caseData.updated_at}
        tags={caseData.tags}
        // Non-PUBLISHED cases are "unlisted": reachable by direct slug but kept
        // out of search engines (the API serves IN_REVIEW by slug, but these are
        // provisional, pre-publication records — see the under-review banner).
        robots={caseData.state !== "PUBLISHED" ? "noindex, nofollow" : null}
      >
        <link
          rel="alternate"
          type="application/json"
          href={`${API_BASE_URL}/api/cases/${id}/`}
          title="Case data (JSON API)"
        />
        <link
          rel="alternate"
          type="application/json+oembed"
          href={`${SITE_URL}/oembed/?url=${encodeURIComponent(canonicalUrl)}&format=json`}
          title={`${caseData.title} oEmbed`}
        />
        {structuredData ? <script type="application/ld+json">{structuredData}</script> : null}
      </Seo>

      <CaseDetailBanner
        caseData={caseData}
        resolvedEntities={resolvedEntities}
        belowTitle={<CaseSeriesBanner caseSlug={canonicalCaseSlug ?? ""} series={caseData.series} />}
        actions={
          <>
            {/* Staff-only "Edit case", shown at the top of the page for any
                logged-in user (the API + admin route guards remain the
                authorization authority). Moved here from the old bottom contact
                strip. Opens the case admin in a new tab. */}
            {isLoggedIn && id && (
              <Button
                asChild
                variant="outline"
                className="gap-2 border-primary/20 bg-background text-primary hover:bg-primary-surface/5 hover:text-primary"
              >
                <a
                  href={`${API_BASE_URL}/admin/cases/case/${id}/change/`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <SquarePen className="h-4 w-4" aria-hidden="true" />
                  <span className="font-semibold">{t("caseDetail.editCase")}</span>
                </a>
              </Button>
            )}
            <ReportCaseDialog caseId={id || ""} caseTitle={caseData.title} />
          </>
        }
        shareAction={{
          label: t("caseDetail.shareCase"),
          onClick: handleBannerShare,
        }}
      />

      <div className="flex-1 pb-20 pt-10 md:pt-12">
        {/* lg:pl-24 reserves the left gutter the FloatingShareSidebar occupies.
            The rail is `fixed left-4` and 58px wide, so its right edge is at
            x=74 at EVERY width, while this container is capped at 1400px and
            centred — meaning a gutter of its own only opens above 1400px. Below
            that the rail sat on the page: at 1024-1400 it covered the first
            character of every link in the sticky section jump-nav.

            min-[1536px]:pl-8 hands the gutter back to the centred container once
            it has one of its own. pl-8, NOT pl-0: the container's own left
            padding is md:px-8, so zeroing it would push content 32px FURTHER
            left than normal and re-create the collision it was meant to end --
            which it did, at 1536-1560, where the jump-nav landed at x=68.

                width   content-left   gap to rail
                1280         32           -42   <- needs the padding
                1440         52           -22   <- needs the padding
                1536        100           +26   <- has its own gutter

            The alternative — hiding the rail below 1536 — was tried and
            rejected: a share control that vanishes on a 1440px laptop and
            returns on a wider screen is worse than one that is always there. */}
        <div className="layout-container lg:pl-24 min-[1536px]:pl-8">
          <div className="min-w-0">
            <div className="min-w-0">
              <FloatingShareSidebar
                url={canonicalUrl}
                title={caseData.title}
                description={metaDescription}
                open={isShareOpen}
                onOpenChange={setIsShareOpen}
              />

              <CaseDisclaimerBanner>{t("footer.disclaimer")}</CaseDisclaimerBanner>

              {caseData.state === "IN_REVIEW" && (
                <Alert className="no-print mb-5 items-start border-alert-strong/25 bg-alert-strong/10 dark:border-alert-strong/25 dark:bg-alert-strong/10 sm:mb-6">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-alert-strong dark:text-alert-strong" />
                  <AlertDescription className="break-words text-sm text-alert-strong dark:text-alert-strong">
                    {t("caseDetail.inReviewBanner")}
                  </AlertDescription>
                </Alert>
              )}

              <div id="print-content" className="print-content min-w-0">
                {/* Print letterhead. A printed case is a document that leaves
                    the site — handed over, filed, attached to something — so it
                    has to say who published it on its face. It did not: the
                    print stylesheet hides `header` outright and then hides every
                    image and svg inside .print-content, so a printout carried no
                    mark at all. This block is print-only, and print.css grants
                    .print-letterhead an explicit exemption from that img rule. */}
                {/* Layout classes deliberately live in print.css, not here: this
                    block only ever renders in print, and print.css already has
                    later `[class*="mb-"]` and `[class*="pb-"]` overrides that
                    would win against Tailwind utilities set on this element. */}
                <div className="print-letterhead hidden print:flex">
                  <img
                    src="/assets/logo.svg"
                    alt="Jawafdehi"
                    className="h-9 w-auto"
                    width={160}
                    height={36}
                  />
                  {/* Colour and size come from print.css for the same reason
                      as the layout above; a raw palette class here also trips
                      the semantic-token lint rule. */}
                  <span>
                    {t("share.printLetterheadTagline")} · jawafdehi.org
                  </span>
                </div>

                <div className="mb-8 hidden print:block">
                  <h1 className="mb-6 text-4xl font-bold text-foreground">{caseData.title}</h1>

                  <div className="grid grid-cols-1 gap-4">
                    <div className="flex items-start text-muted-foreground">
                      <span className="mr-2 font-semibold">
                        {/* With nobody accused, this list holds every party, petitioners included. */}
                        {t(bannerEntities.some((e) => e.type === "accused")
                          ? "caseDetail.relationTypes.accused"
                          : "caseDetail.partiesInvolved")}:
                      </span>
                      <div className="flex flex-wrap gap-1 text-sm">
                        {visibleAccusedEntities.map((e, index, arr) => {
                          const entity = e.nes_id ? resolvedEntities[e.nes_id] : null;
                          let displayName =
                            entity?.names?.[0]?.en?.full ||
                            entity?.names?.[0]?.ne?.full ||
                            e.display_name ||
                            e.nes_id ||
                            t("common.notAvailable");

                          displayName = translateDynamicText(displayName, currentLang);

                          // Entities are keyed/linked by their NES @id IRI; id-less
                          // binds render as plain text (no profile to link to).
                          const key = e.nes_id ?? `${e.display_name ?? "entity"}-${index}`;
                          const to = entityPath(e.nes_id);

                          return (
                            <span key={key}>
                              {to ? (
                                <Link to={to} className="text-primary hover:underline">
                                  {displayName}
                                </Link>
                              ) : (
                                <span className="text-foreground">{displayName}</span>
                              )}
                              {index < arr.length - 1 && ", "}
                            </span>
                          );
                        })}

                        {collapsedAccused && (
                          <span className="text-muted-foreground">
                            {t("caseDetail.andMoreAccused", { count: hiddenAccusedCount })}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center text-muted-foreground">
                      <span className="mr-2 font-semibold">{t("caseDetail.location")}:</span>
                      <div className="flex flex-wrap gap-1 text-sm">
                        {(() => {
                          const locations = caseData.entities.filter((e) => e.type === "location");

                          return locations.length > 0
                            ? locations.map((e, index) => {
                                const entity = e.nes_id ? resolvedEntities[e.nes_id] : null;
                                let displayName =
                                  entity?.names?.[0]?.en?.full ||
                                  entity?.names?.[0]?.ne?.full ||
                                  e.display_name ||
                                  e.nes_id ||
                                  t("common.notAvailable");

                                displayName = translateDynamicText(displayName, currentLang);

                                const key = e.nes_id ?? `${e.display_name ?? "location"}-${index}`;
                                const to = entityPath(e.nes_id);

                                return (
                                  <span key={key}>
                                    {to ? (
                                      <Link to={to} className="text-primary hover:underline">
                                        {displayName}
                                      </Link>
                                    ) : (
                                      <span className="text-foreground">{displayName}</span>
                                    )}
                                    {index < locations.length - 1 && ", "}
                                  </span>
                                );
                              })
                            : t("common.notAvailable");
                        })()}
                      </div>
                    </div>

                    {caseData.bigo != null && caseData.bigo > 0 && (
                      <div className="flex items-center text-muted-foreground">
                        <span className="text-sm">
                          {t("caseDetail.embezzledAmount")}: {formatBigo(caseData.bigo, i18n.language)}
                        </span>
                      </div>
                    )}

                    {/* Same component as the banner, so the on-screen and
                        printed metadata cannot drift apart. */}
                    <CaseStageDates
                      stages={caseStages(caseData.dates)}
                      language={currentLang}
                      variant="compact"
                      className="text-muted-foreground"
                    />

                    {/* The public byline (authors + first-published date +
                        curated edit history, falling back to the deprecated
                        free-text public_notes). Understated, sits with the case
                        metadata above; the internal NotesSection below is
                        separate. */}
                    <CaseByline
                      authors={caseData.authors}
                      publishDate={caseData.case_publish_date}
                      editHistory={caseData.public_edit_history}
                      markdown={caseData.public_notes}
                    />
                  </div>
                </div>

                <Separator className="mb-8 hidden print:block" />

                {/* The reading pages' body (see ReadingLayout): "on this page" in
                    a 13rem column, the text at most 52rem wide beside it. */}
                <div className="grid min-w-0 gap-6 print:block lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-x-16">
                  <aside className="hidden lg:block min-w-0 lg:col-start-1 lg:row-start-1">
                    <CaseSectionJumpNav
                      activeSection={activeSection}
                      onJump={handleJumpToSection}
                      sections={jumpSections}
                    />
                  </aside>

                  <div className="min-w-0 w-full max-w-[52rem] lg:col-start-2">
                    {/* Reveal entrances, one per section: fades + lifts as each
                        enters the viewport. Inert during pre-render/no-JS/
                        prefers-reduced-motion (content simply renders visible),
                        and the group class lets each CaseSectionHeading's
                        crimson rule draw in off the same trigger. */}
                    {hasAllegations && (
                      <Reveal className="group">
                        <KeyAllegationsSection
                          aiGenerated={isAiGenerated(caseData.ai_generated_sections, "key_allegations")}
                          allegations={keyAllegations}
                          emptyLabel={t("common.notAvailable")}
                          title={t("caseDetail.allegations")}
                        />
                      </Reveal>
                    )}

                    {hasInvolvedParties && (
                      <Reveal className="group">
                        <InvolvedPartiesSection
                          groupedEntities={groupedEntities}
                          language={currentLang}
                          resolvedEntities={resolvedEntities}
                          title={t("caseDetail.partiesInvolved")}
                          forumFor={(entity) =>
                            outcomeForum(entity, caseData.dates, caseData.appeal_verdicts, currentLang)
                          }
                          appealFor={appealFor}
                          translateRelation={(relationType) =>
                            t(`caseDetail.relationTypes.${relationType}`, {
                              defaultValue: t("caseDetail.relationTypes.unknown"),
                            })
                          }
                        />
                      </Reveal>
                    )}

                    {hasTimeline && (
                      <Reveal className="group">
                        <CaseTimelineSection
                          aiGenerated={isAiGenerated(caseData.ai_generated_sections, "timeline")}
                          className="mb-12 print:static print:mb-8"
                          language={currentLang}
                          timeline={caseData.timeline || []}
                          title={t("caseDetail.timeline")}
                        />
                      </Reveal>
                    )}

                    {hasOverview && (
                      <Reveal className="group">
                        <CaseOverviewSection
                          aiGenerated={isAiGenerated(caseData.ai_generated_sections, "description")}
                          description={caseData.description}
                          title={t("caseDetail.overview")}
                        />
                      </Reveal>
                    )}

                    <Reveal className="group">
                      <CourtCasesSection
                        courtCases={(caseData.court_cases ?? []).map((courtCaseId, index) => {
                          const query = courtCaseQueries[index];

                          return {
                            courtCase: query?.data as CourtCase | undefined,
                            id: courtCaseId,
                            isLoading: query?.isLoading ?? false,
                          };
                        })}
                        title={t("caseDetail.courtUpdates", "Court updates")}
                      />
                    </Reveal>

                    <Reveal className="group">
                      <EvidenceSection
                        evidence={caseData.evidence}
                        title={t("caseDetail.evidence")}
                      />
                    </Reveal>

                    <Reveal>
                      <MissingDetailsSection
                        html={caseData.missing_details}
                        title={t("caseDetail.missingDetails")}
                      />
                    </Reveal>

                    <Reveal>
                      <NotesSection
                        html={caseData.notes}
                        title={t("caseDetail.notes")}
                      />
                    </Reveal>

                    {/* Not in a <Reveal>: it must be in the server HTML as
                        links, whatever the reader's scroll position. */}
                    <CaseRelatedCases item={caseData} />
                  </div>
                </div>
              </div>

              {/* In the reading column, under the sections, like everything
                  else after the facts card: the contact card and the public
                  discussion used to span the whole page. */}
              <div className="lg:ml-[calc(13rem+4rem)] lg:max-w-[52rem]">
                <Reveal>
                  <CaseContactStrip
                    email={JAWAFDEHI_EMAIL}
                    whatsappNumber={JAWAFDEHI_WHATSAPP_NUMBER}
                    emailLabel={t("caseDetail.emailLabel")}
                    whatsappLabel={t("caseDetail.whatsappLabel")}
                    title={t("caseDetail.contact")}
                    line={t("caseDetail.contactLine", "Seen a document we don't have, or something we got wrong? Tell us — every case is corrected in the open.")}
                  />
                </Reveal>

                {!CLOSED_SITE && <DisqusComments caseId={id || ""} caseTitle={caseData.title} caseUrl={canonicalUrl} />}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Share Button */}
      {isMobile && (
        <div className="no-print pointer-events-auto fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-3 z-40 sm:right-6">
          <MobileShareExpander
            url={canonicalUrl}
            title={caseData.title}
            description={metaDescription}
          />
        </div>
      )}
    </div>
  );
};

export default CaseDetail;
