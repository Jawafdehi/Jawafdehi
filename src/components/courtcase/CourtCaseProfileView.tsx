import { EmptyState } from "@/components/ui/empty-state";
import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  CalendarCheck,
  CalendarDays,
  ExternalLink,
  Gavel,
  IdCard,
  Landmark,
} from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { CaseStatusBadge } from "@/components/CaseBadge";
import { Skeleton } from "@/components/ui/skeleton";
import type { CourtCase, CourtCaseHearing } from "@/types/jds";
import { CourtCaseChain } from "@/components/courtcase/CourtCaseChain";
import { CourtCaseOrders } from "@/components/courtcase/CourtCaseOrders";
import { formatDateForLanguage, formatDate, convertToBS } from "@/utils/date";
import { formatBSString } from "@/utils/bs-calendar";
import {
  courtStatusBadgeValue,
  courtStatusDisplay,
  formatCourtName,
  type CourtStatusDisplay,
} from "@/utils/court-case-format";
import {
  caseDecision,
  caseIsDecided,
  courtText,
  hearingLabel,
  VERDICT_LABELS,
} from "@/utils/court-hearing-label";
import { futureCourtDate } from "@/lib/court-date-warnings";

const INITIAL_VISIBLE_PARTIES = 3;

/**
 * A register date after today, shown as the court wrote it but flagged as a
 * likely typo rather than presented as fact.
 */
function FutureDateNote({ raw }: Readonly<{ raw: string }>) {
  const { t } = useTranslation();
  return (
    <div className="flex min-w-0 items-start gap-2 text-sm leading-6 text-muted-foreground">
      <AlertTriangle aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-tone-amber" />
      <span>
        {t(
          "courtCaseProfile.futureDate",
          "The court's record shows a future date ({{raw}}); likely a typo in the court register.",
          { raw },
        )}
      </span>
    </div>
  );
}

type PartyRosterProps = {
  names: string[];
  emptyLabel: string;
};

function PartyRoster({ names, emptyLabel }: Readonly<PartyRosterProps>) {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);
  const listId = useId();
  const hasMore = names.length > INITIAL_VISIBLE_PARTIES;
  const visibleNames = isExpanded ? names : names.slice(0, INITIAL_VISIBLE_PARTIES);
  if (names.length === 0) {
    return <span className="text-base font-normal text-muted-foreground">{emptyLabel}</span>;
  }

  return (
    <div className="min-w-0">
      <ul id={listId} className="text-base leading-7 text-primary/85 sm:text-lg sm:leading-8">
        {visibleNames.map((name, index) => (
          <li key={`${name}-${index}`} className="inline break-words">
            {index > 0 ? ", " : ""}
            <span>{name}</span>
          </li>
        ))}
      </ul>

      {hasMore ? (
        <button
          type="button"
          aria-controls={listId}
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((expanded) => !expanded)}
          className="mt-3 inline-flex min-h-11 items-center rounded-full bg-muted px-5 text-[15px] text-primary transition-[transform,background-color] duration-150 ease-out hover:bg-primary/[0.08] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isExpanded
            ? t("courtCaseProfile.showLess", "Show less")
            : t("courtCaseProfile.showMore", {
                count: names.length - INITIAL_VISIBLE_PARTIES,
                defaultValue: `Show ${names.length - INITIAL_VISIBLE_PARTIES} more`,
              })}
        </button>
      ) : null}
    </div>
  );
}

type PartyPresentationProps = {
  plaintiffs: string[];
  defendants: string[];
};

function PartyPresentation({ plaintiffs, defendants }: Readonly<PartyPresentationProps>) {
  const { t } = useTranslation();
  const plaintiff = (
    <div className="min-w-0">
      <div className="mb-1.5 text-[15px] text-muted-foreground">
        {t("courtCaseProfile.labels.plaintiff", "Plaintiff")}
      </div>
      <PartyRoster
        names={plaintiffs}
        emptyLabel={t("courtCaseProfile.noParties", "No party recorded")}
      />
    </div>
  );
  const defendant = (
    <div className="min-w-0">
      <div className="mb-1.5 text-[15px] text-muted-foreground">
        {t("courtCaseProfile.labels.defendant", "Defendant")}
      </div>
      <PartyRoster
        names={defendants}
        emptyLabel={t("courtCaseProfile.noParties", "No party recorded")}
      />
    </div>
  );

  return <div className="space-y-7">{plaintiff}{defendant}</div>;
}

// ── Parties Helper ───────────────────────────────────────────────────────

function getParties(courtCase?: CourtCase) {
  const plaintiffs: string[] = [];
  const defendants: string[] = [];

  if (!courtCase) return { plaintiffs, defendants };

  for (const entity of courtCase.entities ?? []) {
    const side = entity.side?.toLowerCase();
    if (side === "plaintiff" || side === "वादी") {
      plaintiffs.push(entity.name);
    } else if (side === "defendant" || side === "प्रतिवादी") {
      defendants.push(entity.name);
    }
  }

  if (plaintiffs.length === 0 && courtCase.plaintiff) {
    plaintiffs.push(courtCase.plaintiff);
  }
  if (defendants.length === 0 && courtCase.defendant) {
    defendants.push(courtCase.defendant);
  }

  return { plaintiffs, defendants };
}

// ── Activity Badge Helper ────────────────────────────────────────────────

// The label comes from the court's own status column (see
// utils/court-hearing-label). A row with no status is a cause-list listing and
// reads "Listed for hearing" — never "Order", which is what this used to default
// to for ~236k Supreme Court rows that recorded no order at all.
function getActivityBadgeText(
  hearing: CourtCaseHearing,
  translate: (key: string, defaultValue: string) => string,
): { text: string; isOrder: boolean; neutral: boolean } {
  const label = hearingLabel(hearing);
  return {
    text: label.labelKey ? translate(label.labelKey, label.labelFallback) : label.labelFallback,
    isOrder: label.isOrder,
    // A listing records nothing the court did, so it gets no colour: the
    // crimson accent read as a warning on a row that is only "listed".
    neutral: label.kind === "listed",
  };
}

// The decided pill, for a case whose register status is empty but which our
// record shows as decided (verdict date, verdict, or a sitting marked फैसला).
const DECIDED_FALLBACK: CourtStatusDisplay = {
  labelKey: "courtCaseDetail.status.decided",
  labelFallback: "Decided",
  detail: null,
};

// ── Component Props ──────────────────────────────────────────────────────

export interface CourtCaseProfileViewProps {
  courtCase?: CourtCase;
  caseNumber: string;
  courtIdentifier: string;
  isLoading: boolean;
}

export function CourtCaseProfileView({
  courtCase,
  caseNumber,
  courtIdentifier,
  isLoading,
}: Readonly<CourtCaseProfileViewProps>) {
  // Ahead of the isLoading early return: a hook must not sit behind a branch.
  const { t, i18n } = useTranslation();

  if (isLoading) {
    return <CourtCaseProfileSkeleton />;
  }

  const language = typeof i18n.language === "string" ? i18n.language : "en";
  const displayTitle = courtCase?.case_type || caseNumber || t("courtCaseProfile.fallbackTitle", "Court case");
  // Language is required, not optional: `formatCourtName` defaults to "en", so
  // omitting it rendered "Kathmandu District Court" on the Nepali site instead
  // of "Kathmandu जिल्ला अदालत".
  const courtName = formatCourtName(
    courtCase?.court_identifier || courtIdentifier,
    language,
  );
  // The register's status when it has one. When it is empty (every Supreme
  // Court row today) a decided case still says so; an undecided one shows no
  // pill at all rather than claiming "Ongoing" on no evidence.
  const registerStatus = courtStatusDisplay(courtCase?.case_status);
  const decidedOnRecord = !registerStatus && courtCase ? caseIsDecided(courtCase) : false;
  const statusDisplay = registerStatus ?? (decidedOnRecord ? DECIDED_FALLBACK : null);
  const statusBadgeValue = registerStatus
    ? courtStatusBadgeValue(courtCase?.case_status)
    : "resolved";

  const decisionOutcome = courtCase ? caseDecision(courtCase) : { outcome: null, source: null };
  const decisionText =
    decisionOutcome.source === "verdict_type" && decisionOutcome.outcome
      ? VERDICT_LABELS[decisionOutcome.outcome][language === "ne" ? "ne" : "en"]
      : decisionOutcome.outcome;

  // Court records are Nepal-first regardless of the interface language. Passing
  // "ne" makes the BS date primary and leaves AD as a parenthesised reference.
  // A date after today is a typo in the court's register: flagged, never shown as fact.
  const registeredFuture = courtCase ? futureCourtDate(courtCase, "registration") : null;
  const decisionFuture = courtCase ? futureCourtDate(courtCase, "verdict") : null;
  const registered = !registeredFuture && courtCase?.registration_date_ad
    ? formatDateForLanguage(
        courtCase.registration_date_ad,
        "PP",
        courtCase.registration_date_bs,
        "ne",
      )
    : null;

  const decision = !decisionFuture && courtCase?.verdict_date_ad
    ? formatDateForLanguage(
        courtCase.verdict_date_ad,
        "PP",
        courtCase.verdict_date_bs,
        "ne",
      )
    : null;

  const { plaintiffs, defendants } = getParties(courtCase);

  const hearings = [...(courtCase?.hearings ?? [])].sort((a, b) => {
    if (!a.hearing_date_ad && !b.hearing_date_ad) return 0;
    if (!a.hearing_date_ad) return 1;
    if (!b.hearing_date_ad) return -1;
    // The API sends the newest id first, so same-day entries need the id too.
    return a.hearing_date_ad.localeCompare(b.hearing_date_ad) || a.id - b.id;
  });

  const sourceUrl = courtCase?.material_id
    ? courtCase.material_id.includes("/material/")
      ? courtCase.material_id.slice(courtCase.material_id.indexOf("/material/"))
      : courtCase.material_id
    : null;

  return (
    <article className="space-y-10 text-foreground">
      <section id="case-summary" aria-labelledby="case-summary-heading" className="scroll-mt-28">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <h1 id="case-summary-heading" className="font-home-display max-w-4xl text-pretty text-[2rem] text-primary sm:text-[2.25rem] lg:text-[2.625rem] [:root[lang=en]_&]:leading-[1.08]">
            {displayTitle}
          </h1>

          {statusDisplay ? (
            <div className="flex shrink-0 flex-col items-start gap-1 pt-1 sm:items-end">
              <CaseStatusBadge status={statusBadgeValue}>
                {t(statusDisplay.labelKey, statusDisplay.labelFallback)}
              </CaseStatusBadge>
              {statusDisplay.detail ? (
                <span className="text-xs text-muted-foreground">{statusDisplay.detail}</span>
              ) : null}
            </div>
          ) : null}
        </div>

        <h2 className="font-case-section-title mt-12">
          {t("courtCaseProfile.summary", "Case summary")}
        </h2>

        <div className="mt-7 space-y-4 text-base">
          <div className="flex items-start gap-4">
            <div className="flex w-40 shrink-0 items-center gap-2.5 pt-0.5 text-[15px] text-muted-foreground sm:w-48">
              <IdCard className="h-[1.125rem] w-[1.125rem] shrink-0 text-muted-foreground/80" aria-hidden="true" />
              <span>{t("courtCaseProfile.labels.caseNumber", "Case number")}</span>
            </div>
            <div className="min-w-0 break-words text-base tabular-nums text-primary" translate="no">
              {caseNumber}
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="flex w-40 shrink-0 items-center gap-2.5 pt-0.5 text-[15px] text-muted-foreground sm:w-48">
              <Landmark className="h-[1.125rem] w-[1.125rem] shrink-0 text-muted-foreground/80" aria-hidden="true" />
              <span>{t("courtCaseProfile.labels.court", "Court")}</span>
            </div>
            <div className="min-w-0 break-words text-base text-primary">
              {courtName}
            </div>
          </div>

          {registered ? (
            <div className="flex items-start gap-4">
              <div className="flex w-40 shrink-0 items-center gap-2.5 pt-0.5 text-[15px] text-muted-foreground sm:w-48">
                <CalendarCheck className="h-[1.125rem] w-[1.125rem] shrink-0 text-muted-foreground/80" aria-hidden="true" />
                <span>{t("courtCaseProfile.labels.registered", "Registered")}</span>
              </div>
              <div className="min-w-0 break-words text-base text-primary">
                {registered.primary}
                {registered.secondary ? ` (${registered.secondary})` : ""}
              </div>
            </div>
          ) : registeredFuture ? (
            <div className="flex items-start gap-4">
              <div className="flex w-40 shrink-0 items-center gap-2.5 pt-0.5 text-[15px] text-muted-foreground sm:w-48">
                <CalendarCheck className="h-[1.125rem] w-[1.125rem] shrink-0 text-muted-foreground/80" aria-hidden="true" />
                <span>{t("courtCaseProfile.labels.registered", "Registered")}</span>
              </div>
              <FutureDateNote raw={registeredFuture} />
            </div>
          ) : null}

          {decision ? (
            <div className="flex items-start gap-4">
              <div className="flex w-40 shrink-0 items-center gap-2.5 pt-0.5 text-[15px] text-muted-foreground sm:w-48">
                <CalendarDays className="h-[1.125rem] w-[1.125rem] shrink-0 text-muted-foreground/80" aria-hidden="true" />
                <span>{t("courtCaseProfile.labels.decisionDate", "Decision date")}</span>
              </div>
              <div className="min-w-0 break-words text-base text-primary">
                {decision.primary}
                {decision.secondary ? ` (${decision.secondary})` : ""}
              </div>
            </div>
          ) : decisionFuture ? (
            <div className="flex items-start gap-4">
              <div className="flex w-40 shrink-0 items-center gap-2.5 pt-0.5 text-[15px] text-muted-foreground sm:w-48">
                <CalendarDays className="h-[1.125rem] w-[1.125rem] shrink-0 text-muted-foreground/80" aria-hidden="true" />
                <span>{t("courtCaseProfile.labels.decisionDate", "Decision date")}</span>
              </div>
              <FutureDateNote raw={decisionFuture} />
            </div>
          ) : null}

          {decisionText ? (
            <div className="flex items-start gap-4">
              <div className="flex w-40 shrink-0 items-center gap-2.5 pt-0.5 text-sm text-muted-foreground sm:w-48 sm:text-base">
                <Gavel className="h-[1.125rem] w-[1.125rem] shrink-0 text-muted-foreground/80" aria-hidden="true" />
                <span>{t("courtCaseProfile.labels.decision", "Decision")}</span>
              </div>
              <div className="min-w-0 break-words text-base font-medium text-foreground sm:text-lg">
                {decisionText}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section id="parties" aria-labelledby="parties-heading" className="scroll-mt-28">
        <h2
          id="parties-heading"
          className="font-case-section-title"
        >
          {t("courtCaseProfile.parties", "Parties")}
        </h2>

        <div className="mt-7">
          <PartyPresentation plaintiffs={plaintiffs} defendants={defendants} />
        </div>
      </section>

      {/* Self-hiding: absent (older API) or empty renders nothing. */}
      <CourtCaseChain chain={courtCase?.court_chain} />

      <section id="activity" aria-labelledby="activity-heading" className="scroll-mt-28">
        <h2
          id="activity-heading"
          className="font-case-section-title"
        >
          {t("courtCaseProfile.activity.heading", "Case activity")}
        </h2>

        {hearings.length > 0 ? (
          <div className="relative mt-7 pl-1">
            {hearings.map((hearing, idx) => {
              const badge = getActivityBadgeText(hearing, t);
              const decisionCell = courtText(hearing.decision_type);
              const dateAd = hearing.hearing_date_ad
                ? formatDate(hearing.hearing_date_ad, "PP")
                : "—";
              const dateBs =
                formatBSString(hearing.hearing_date_bs) ||
                (hearing.hearing_date_ad
                  ? convertToBS(hearing.hearing_date_ad)?.formatted
                  : null);
              const primaryDate = dateBs || dateAd;
              const secondaryDate = dateBs ? dateAd : null;
              const isLast = idx === hearings.length - 1;

              return (
                <div key={hearing.id ?? idx} className="relative flex gap-5 pb-8 last:pb-2">
                  {/* Vertical connecting timeline line */}
                  {!isLast && (
                    <div
                      className="absolute left-[5px] top-3 bottom-0 w-[2px] bg-border/60"
                      aria-hidden="true"
                    />
                  )}

                  {/* Dot */}
                  <div className="relative z-10 mt-1.5 flex h-3 w-3 shrink-0 items-center justify-center">
                    <div className="h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-background" />
                  </div>

                  {/* Hearing Content: Date + Activity card */}
                  <div className="flex flex-1 flex-col sm:flex-row sm:items-start gap-4 sm:gap-8 min-w-0">
                    {/* Date Block */}
                    <div className="w-40 shrink-0">
                      <div className="text-base font-medium tabular-nums text-primary">
                        {primaryDate}
                      </div>
                      {secondaryDate && (
                        <div className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                          {secondaryDate}
                        </div>
                      )}
                    </div>

                    {/* Order & Judge Details */}
                    <div className="flex-1 min-w-0 space-y-3.5">
                      <div>
                        <Badge
                          variant="outline"
                          data-tone={badge.neutral ? "neutral" : "accent"}
                          // Pills in the site's style: sentence case, regular
                          // weight. "Listed for hearing" stays neutral grey;
                          // an outcome takes a light crimson wash.
                          className={
                            badge.neutral
                              ? "rounded-full border-transparent bg-muted px-3 py-1 text-[13px] font-normal text-muted-foreground"
                              : "rounded-full border-transparent bg-accent/10 px-3 py-1 text-[13px] font-normal text-accent"
                          }
                        >
                          {badge.text}
                        </Badge>
                      </div>

                      {hearing.judge_names && (
                        <div>
                          <div className="text-[15px] text-muted-foreground">
                            {t("courtCaseProfile.activity.judge", "Judge")}
                          </div>
                          <div className="mt-0.5 whitespace-pre-line text-base leading-7 text-primary/85">
                            {hearing.judge_names}
                          </div>
                        </div>
                      )}

                      {decisionCell && (
                        <div>
                          <div className="text-[15px] text-muted-foreground">
                            {badge.isOrder
                              ? t("courtCaseProfile.activity.order", "Order")
                              : t("courtCaseProfile.activity.details", "Details")}
                          </div>
                          <div className="mt-0.5 text-base leading-7 text-primary/85">
                            {decisionCell}
                          </div>
                        </div>
                      )}

                      {hearing.remarks && (
                        <div>
                          <div className="text-[15px] text-muted-foreground">
                            {t("courtCaseProfile.activity.remarks", "Remarks")}
                          </div>
                          <div className="text-sm sm:text-base text-muted-foreground mt-0.5 leading-relaxed">
                            {hearing.remarks}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            compact
            kind="waiting"
            title={t("courtCaseProfile.activity.emptyTitle", "No hearings yet")}
            description={t("courtCaseProfile.activity.empty", "No hearings or activity recorded yet for this court case.")}
          />
        )}
      </section>

      {/* Self-hiding: absent (older API) or empty renders nothing. */}
      <CourtCaseOrders orders={courtCase?.orders} chargeSheets={courtCase?.charge_sheets} />

      <section id="source" aria-labelledby="source-heading" className="scroll-mt-28">
        <h2
          id="source-heading"
          className="font-case-section-title"
        >
          {t("courtCaseProfile.source.heading", "Source")}
        </h2>

        <div className="flex flex-col gap-3 pt-7 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg text-primary">
              {t("courtCaseProfile.source.title", "Jawafdehi Governance Archive")}
            </h3>
            <p className="mt-1 max-w-lg text-base leading-7 text-muted-foreground">
              {t("courtCaseProfile.source.description", "Court listings, hearings and orders harvested from Nepal's public court records.")}
            </p>
          </div>

          {sourceUrl ? (
            <Link
              to={sourceUrl}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-muted px-5 text-[15px] text-primary transition-colors hover:bg-primary/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{t("courtCaseProfile.source.view", "View source")}</span>
              <ExternalLink className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </section>
    </article>
  );
}

export function CourtCaseProfileSkeleton() {
  return (
    <div className="space-y-12" data-testid="court-case-skeleton">
      {/* Title & Status badge */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <Skeleton className="h-10 w-3/4 max-w-md sm:h-12" />
        <Skeleton className="h-6 w-24 rounded-full" />
      </div>

      {/* Metadata Rows */}
      <div className="space-y-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-4">
            <div className="flex w-40 sm:w-48 items-center gap-2.5">
              <Skeleton className="h-[1.125rem] w-[1.125rem] rounded-sm" />
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="h-5 w-52" />
          </div>
        ))}
      </div>

      {/* Parties */}
      <div className="space-y-4 pt-3">
        <Skeleton className="h-3.5 w-20" />
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-4 sm:gap-6">
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-7 w-3/4" />
          </div>
          <div className="flex justify-center">
            <Skeleton className="h-9 w-9 rounded-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-7 w-3/4" />
          </div>
        </div>
      </div>

      {/* Case Activity */}
      <div className="space-y-6 pt-3">
        <Skeleton className="h-3.5 w-28" />
        <div className="flex gap-5">
          <Skeleton className="h-3 w-3 rounded-full mt-1.5" />
          <div className="flex flex-1 flex-col sm:flex-row gap-4 sm:gap-8">
            <Skeleton className="h-5 w-36" />
            <div className="space-y-2.5 flex-1">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-5 w-64" />
            </div>
          </div>
        </div>
      </div>

      {/* Source */}
      <div className="space-y-3 pt-3">
        <Skeleton className="h-3.5 w-16" />
        <div className="flex justify-between items-center">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
          <Skeleton className="h-4 w-24" />
        </div>
      </div>
    </div>
  );
}
