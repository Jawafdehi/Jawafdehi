import { useTranslation } from "react-i18next";
import { AlertTriangle, Gavel, Landmark } from "@/components/icons";

import { AnimatedCount } from "@/components/ui/animated-count";
import { compactCountParts, formatCompactCount, formatCount } from "@/utils/number";
import type { DataLakeMetrics } from "@/types/jds";
import { bsYearRows, futureBsYears } from "@/lib/data-quality";
import { CourtYearMatrix } from "./CourtYearMatrix";
import { CourtYearTrend } from "./CourtYearTrend";

/** A single scale figure with an icon and label. */
function ScaleTile({
  icon,
  value,
  label,
}: {
  icon: React.ReactNode;
  value: number;
  label: string;
}) {
  return (
    <div className="rounded-[20px] border border-border/70 bg-surface p-5">
      <div className="mb-3 text-accent">{icon}</div>
      <p className="text-3xl font-medium tabular-nums text-primary">
        {/* A headline figure: lakh/crore, as on the home page. */}
        <ScaleValue value={value} />
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{label}</p>
    </div>
  );
}

function ScaleValue({ value }: Readonly<{ value: number }>) {
  const { i18n } = useTranslation();
  const parts = compactCountParts(value);
  return (
    <AnimatedCount
      end={parts.value}
      decimals={parts.decimals}
      suffix={parts.unit || undefined}
      display={formatCompactCount(value, i18n.language)}
      duration={1.2}
      language={i18n.language}
    />
  );
}

/**
 * Court records whose register gives a filing year after this one (BS 2680,
 * 2981: typos in the court's own register). The charts leave them out; this
 * line says so, so the impossible year is flagged rather than plotted as fact.
 * The stored date stays as the court wrote it.
 */
function FutureYearNote({ ngm }: { ngm?: DataLakeMetrics }) {
  const { t, i18n } = useTranslation();
  const future = futureBsYears(ngm?.by_year);
  if (!future.length) return null;
  const count = future.reduce((sum, row) => sum + row.count, 0);
  const years = future.map((row) => formatCount(row.bs_year, { useGrouping: false }, i18n.language)).join(", ");
  return (
    <p className="mt-3 flex items-start gap-2 text-sm leading-6 text-muted-foreground">
      <AlertTriangle aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-tone-amber" />
      <span>
        {t("dataQuality.courtCases.futureYears", {
          count,
          n: formatCount(count, undefined, i18n.language),
          years,
        })}
      </span>
    </p>
  );
}

/**
 * "Court cases." The judicial record base behind every case: the scale of court
 * records and the courts they span, then a court x year heatmap that shows how
 * that volume distributes across court levels and time. Entities and materials
 * live in their own sections; the standalone per-court-level bars are gone —
 * their totals are the heatmap's row totals now.
 */
export function EvidenceBackbone({ ngm }: { ngm?: DataLakeMetrics }) {
  const { t } = useTranslation();

  return (
    <section className="border-t border-border pt-10">
      <h2 className="font-case-section-title">
        {t("dataQuality.courtCases.heading", "Court cases")}
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        {t(
          "dataQuality.courtCases.description",
          "Each case is cross-checked against lakhs of public court records. This is the judicial record base the investigation stands on.",
        )}
      </p>

      {ngm && (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ScaleTile
            icon={<Gavel className="h-6 w-6" />}
            value={ngm.court_cases_total}
            label={t("dataQuality.backbone.courtRecords", "Court records")}
          />
          <ScaleTile
            icon={<Landmark className="h-6 w-6" />}
            value={ngm.courts_total}
            label={t("dataQuality.backbone.courts", "Courts covered")}
          />
        </div>
      )}

      {/* Both guards mirror the charts' own BS-year filter, so a pre-cutover
          payload leaves no orphan heading above an empty chart. */}
      {bsYearRows(ngm?.by_year).length ? (
        <div className="mt-8">
          <p className="mb-3 text-[15px] text-muted-foreground">
            {t(
              "dataQuality.courtCases.trendHeading",
              "Court cases filed per year (Bikram Sambat)",
            )}
          </p>
          <CourtYearTrend ngm={ngm} />
          <FutureYearNote ngm={ngm} />
        </div>
      ) : null}

      {bsYearRows(ngm?.by_court_type_year).length ? (
        <div className="mt-8">
          <p className="mb-3 text-[15px] text-muted-foreground">
            {t(
              "dataQuality.courtCases.matrixHeading",
              "Court records by level and year (Bikram Sambat)",
            )}
          </p>
          <CourtYearMatrix ngm={ngm} />
        </div>
      ) : null}
    </section>
  );
}
