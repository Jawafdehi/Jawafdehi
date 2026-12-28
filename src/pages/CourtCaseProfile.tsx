import { useRecordQuery } from "@/hooks/useRecordQuery";
import { PageBreadcrumb } from "@/components/ui/page-breadcrumb";
import { type MouseEvent, useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { Seo } from "@/components/Seo";
import { EmptyState } from "@/components/ui/empty-state";
import { CourtCaseProfileView } from "@/components/courtcase/CourtCaseProfileView";
import { CourtCaseRelatedCases } from "@/components/CourtCaseRelatedCases";
import { CaseSectionJumpNav, type CaseJumpSection } from "@/components/case-detail/case-section-jump-nav";
import { getCourtCaseFull } from "@/services/datalake-api";
import { courtCaseIri as buildCourtCaseIri } from "@/queries/related-cases";
import { courtCaseMeta } from "@/utils/court-case-meta";
import { jsonLdString } from "@/utils/json-ld";
import { pageCard } from "@/utils/page-cards";
import { SITE_NAME } from "@/utils/seo";

const courtCard = pageCard("court-records");

// The /courtcase/* splat tail is the courtcase IRI path component
// `<court>/<case_number>` (e.g. `special/081-CR-0079`); we rebuild the canonical
// @id IRI from it for data fetching, related records, and structured metadata.
function parseTail(tail: string): { court: string; caseNumber: string } | null {
  const i = tail.indexOf("/");
  if (i === -1) return null;
  const court = tail.slice(0, i);
  // useParams()/splat is already URL-decoded by React Router; a second
  // decodeURIComponent would throw URIError on any literal "%" in a case number.
  const caseNumber = tail.slice(i + 1).replace(/\/+$/, "");
  if (!court || !caseNumber) return null;
  return { court, caseNumber };
}

export default function CourtCaseProfile() {
  const { t } = useTranslation();
  const params = useParams();
  const navigate = useNavigate();
  const tail = params["*"] || "";
  const parsed = parseTail(tail);
  const [activeSection, setActiveSection] = useState("case-summary");

  const { data, isLoading, isError, error } = useRecordQuery({
    queryKey: ["datalake-courtcase", parsed?.court, parsed?.caseNumber],
    queryFn: () => getCourtCaseFull(parsed!.court, parsed!.caseNumber),
    enabled: Boolean(parsed),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const caseNumber = parsed?.caseNumber ?? "";
  // The canonical court-case @id IRI lowercases court + case number (matches the
  // backend build_courtcase_iri); use it as the JSON-LD `url` so the structured
  // data points at one canonical URL, not a mixed-case duplicate.
  const courtCaseIri = parsed ? buildCourtCaseIri(parsed.court, parsed.caseNumber) : "";
  const title = data
    ? `${caseNumber} — ${data.case_type || t("courtCaseProfile.fallbackTitle", "Court case")}`
    : caseNumber || t("courtCaseProfile.fallbackTitle", "Court case");

  // The orders section also lists the case's charge sheets, so either one shows it.
  const orderCount =
    (Array.isArray(data?.orders) ? data.orders.length : 0) +
    (Array.isArray(data?.charge_sheets) ? data.charge_sheets.length : 0);
  const chainCount = Array.isArray(data?.court_chain) ? data.court_chain.length : 0;
  const jumpSections = useMemo<CaseJumpSection[]>(
    () => [
      { id: "case-summary", label: t("courtCaseProfile.summary", "Case summary") },
      { id: "parties", label: t("courtCaseProfile.parties", "Parties") },
      ...(chainCount > 0
        ? [{ id: "appeals", label: t("courtCaseProfile.chain.nav", "Appeal history") }]
        : []),
      { id: "activity", label: t("courtCaseProfile.activity.heading", "Case activity") },
      // Only when the section renders (it hides on an empty or absent list).
      ...(orderCount > 0
        ? [{ id: "orders", label: t("courtCaseProfile.orders.nav", "Court orders") }]
        : []),
      { id: "source", label: t("courtCaseProfile.source.heading", "Source") },
    ],
    [t, orderCount, chainCount],
  );

  useEffect(() => {
    const sectionElements = jumpSections
      .map((section) => document.getElementById(section.id))
      .filter((element): element is HTMLElement => Boolean(element));

    if (sectionElements.length === 0) return;

    let animationFrame = 0;
    const updateActiveSection = () => {
      animationFrame = 0;
      const readingLine = window.innerHeight * 0.5;
      let nextActiveSection = sectionElements[0].id;

      for (const section of sectionElements) {
        if (section.getBoundingClientRect().top <= readingLine) {
          nextActiveSection = section.id;
        } else {
          break;
        }
      }

      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8) {
        nextActiveSection = sectionElements[sectionElements.length - 1].id;
      }

      setActiveSection((current) =>
        current === nextActiveSection ? current : nextActiveSection,
      );
    };
    const scheduleUpdate = () => {
      if (!animationFrame) animationFrame = window.requestAnimationFrame(updateActiveSection);
    };

    updateActiveSection();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    return () => {
      if (animationFrame) window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [jumpSections]);

  const handleJumpToSection = (sectionId: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const target = document.getElementById(sectionId);
    if (!target) return;

    setActiveSection(sectionId);
    target.scrollIntoView({ behavior: "smooth", block: "start" });
    navigate(`#${sectionId}`, { replace: true });
  };

  // Title and description from the record — charge, court, date, OUTCOME —
  // instead of one sentence shared by 19,217 pages. See courtCaseMeta for why
  // the outcome is in the snippet and party names are not.
  const meta = data && parsed ? courtCaseMeta(data, parsed.court) : null;

  // schema.org JSON-LD for crawlers (parity with the retired R2 landing pages). A
  // court case is a document/record, so CreativeWork (matches MaterialProfile) —
  // NOT Legislation, which is schema.org's type for statutes/acts. Serialised by
  // jsonLdString: a court's own case-type text must not be able to close the
  // <script> element.
  const jsonLd = data
    ? jsonLdString({
        "@context": "https://schema.org",
        "@type": "CreativeWork",
        name: title,
        url: courtCaseIri,
        identifier: caseNumber,
        inLanguage: "ne",
        isAccessibleForFree: true,
        ...(meta ? { description: meta.description } : {}),
        ...(data.registration_date_ad ? { dateCreated: data.registration_date_ad } : {}),
        publisher: { "@type": "Organization", name: SITE_NAME },
      })
    : null;

  return (
    <main id="main-content" className="min-h-screen bg-background py-8 md:py-12">
      {parsed ? (
        // Through <Seo>, like every other record page. This page wrote its own
        // Helmet tags and, unlike cases, entities and materials, never emitted a
        // rel=canonical — so `/courtcase/Special/071-CR-0232` and its lowercase
        // form were two indexable URLs for one record. The canonical is the
        // lowercase IRI the API sitemap advertises (buildCourtCaseIri).
        <Seo
          title={meta?.title ?? `${title} | Jawafdehi`}
          description={
            meta?.description ?? `Court case ${caseNumber} in the Jawafdehi governance archive.`
          }
          canonicalUrl={courtCaseIri}
          // No per-case picture: the court-records share card, not the generic one.
          imageUrl={courtCard.imageUrl}
          imageAlt={courtCard.imageAlt}
          imageWidth={courtCard.imageWidth}
          imageHeight={courtCard.imageHeight}
        >
          {jsonLd ? <script type="application/ld+json">{jsonLd}</script> : null}
        </Seo>
      ) : null}

      <div className="layout-container">
        <PageBreadcrumb className="mb-8 md:mb-10"
          items={[
            { label: t("nav.home"), to: "/" },
            { label: t("nav.courtCases", "Court cases"), to: "/search/?type=courtcase" },
            ...(parsed ? [{ label: parsed.caseNumber, mono: true }] : []),
          ]}
        />

        {!parsed || isError ? (
          // A failed request is not a missing record: only a bad reference or
          // a 404 says "not found".
          parsed && (error as { statusCode?: number } | null)?.statusCode !== 404 ? (
            <EmptyState fullHeight headingLevel="h1"
              kind="couldNotLoad"
              title={t("courtCaseProfile.errorTitle", "This court case didn't load")}
              description={t("courtCaseProfile.error", "Something went wrong on our side. Please try again in a moment.")}
            />
          ) : (
            <EmptyState fullHeight headingLevel="h1"
              kind="notFound"
              title={t("courtCaseProfile.notFoundTitle", "Court case not found")}
              description={t("courtCaseProfile.notFound", "This court case could not be found in the Jawafdehi governance archive.")}
            />
          )
        ) : (
          // The reading pages' body: "on this page" in a 13rem column, the
          // text at most 52rem wide beside it; on a phone, a scrolling row.
          <div className="min-w-0 space-y-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-x-16 lg:space-y-0">
            <div className="lg:hidden">
              <CaseSectionJumpNav
                activeSection={activeSection}
                onJump={handleJumpToSection}
                sections={jumpSections}
              />
            </div>

            <aside className="hidden min-w-0 lg:block">
              <div className="sticky top-28 pt-2">
                <CaseSectionJumpNav
                  activeSection={activeSection}
                  onJump={handleJumpToSection}
                  sections={jumpSections}
                />
              </div>
            </aside>

            <div className="min-w-0 max-w-[52rem] space-y-16">
              <CourtCaseProfileView
                courtCase={data}
                caseNumber={caseNumber.toUpperCase()}
                courtIdentifier={parsed.court}
                isLoading={isLoading}
              />

              {/* The reverse of the case -> court-case link: published Jawafdehi
                  cases citing this court case. Self-hiding when there are none. */}
              <CourtCaseRelatedCases courtCaseIri={courtCaseIri} />
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
