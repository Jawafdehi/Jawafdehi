import type { TFunction } from "i18next";

import { adStringToBSString } from "@/utils/bs-calendar";

/**
 * The "register" data face, as an inline font stack for SVG chart text
 * (recharts ticks / labels) where a Tailwind `font-mono` class can't reach.
 * Mirrors `fontFamily.mono` in tailwind.config.ts.
 */
export const MONO_STACK =
  "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace";

/**
 * "3 hours ago" — a human-friendly, LOCALIZED freshness string for the
 * snapshot's `last_updated` timestamp, or null when the timestamp is
 * missing/invalid.
 *
 * Rolls a small relative-time formatter instead of reaching for date-fns'
 * `formatDistanceToNow`: the installed date-fns (v3) ships no Nepali ("ne")
 * locale, so that call always renders in English regardless of the active UI
 * language, producing a mixed-language string in Nepali mode (e.g.
 * "डेटा 3 hours ago अद्यावधिक गरिएको"). `t` drives the unit words via
 * i18next's `_one`/`_other` pluralization, the same convention already used
 * elsewhere in this app (see `guestAnswerBlock.resultSummary`).
 */
export function formatFreshness(
  iso: string | null | undefined,
  t: TFunction,
): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;

  const seconds = Math.max(0, (Date.now() - date.getTime()) / 1000);
  if (seconds < 45) return t("dataQuality.ribbon.freshness.justNow", "just now");

  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t("dataQuality.ribbon.freshness.minutesAgo", { count: minutes });

  const hours = Math.round(minutes / 60);
  if (hours < 24) return t("dataQuality.ribbon.freshness.hoursAgo", { count: hours });

  const days = Math.round(hours / 24);
  if (days < 30) return t("dataQuality.ribbon.freshness.daysAgo", { count: days });

  const months = Math.round(days / 30);
  return t("dataQuality.ribbon.freshness.monthsAgo", { count: months });
}

/**
 * Gregorian span a Bikram Sambat year covers, as a start year and two-digit
 * tail: BS 2081 -> "2024/25".
 *
 * Pure arithmetic, no calendar conversion: the BS year turns in mid-Baishakh
 * (mid-April), so it always opens in AD year BS-57 and closes in BS-56. The pair
 * is the point — it says out loud that no single AD year lines up with a BS one,
 * which is exactly the confusion an AD-labelled axis used to create here.
 */
export function adSpanForBsYear(bsYear: number): string {
  const start = bsYear - 57;
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
}

/**
 * Per-year rows that actually carry a BS year, dropping any that don't.
 *
 * Guards the deploy window: the API and this app ship independently, so for a
 * few minutes the served statistics snapshot can still be the pre-cutover one
 * keyed by an AD `year`. Rendering that anyway is not a cosmetic blemish — every
 * row collapses into a single `undefined` year, so the heatmap silently merges
 * two decades into one column while its totals still look right, and the year
 * filter offers "BS  (AD NaN/NaN)". Dropping the rows falls back to the section's
 * designed empty state (the charts already render nothing without their field)
 * and self-heals on the next snapshot refresh.
 */
export function bsYearRows<T>(
  rows: readonly T[] | undefined,
  now: Date = new Date(),
): T[] {
  const current = currentBsYear(now);
  return (rows ?? []).filter((row) => {
    const year = (row as { bs_year?: unknown }).bs_year;
    // A year after this one is a typo in a court register (BS 2680, 2981), not
    // a filing: plotting it adds an impossible column. futureBsYears() lists it.
    return typeof year === "number" && (current === null || year <= current);
  });
}

/** Today's Bikram Sambat year in Nepal time, or null if it can't be worked out. */
export function currentBsYear(now: Date = new Date()): number | null {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kathmandu",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const bs = adStringToBSString(ymd);
  return bs ? Number(bs.slice(0, 4)) : null;
}

/**
 * The BS years after the current one that bsYearRows() leaves out, each with
 * its record count summed across rows (the matrix splits a year by court
 * level), oldest first. The section names them under the chart instead of
 * plotting them, so the impossible date is flagged, not shown as fact.
 */
export function futureBsYears(
  rows: readonly { bs_year?: unknown; count?: unknown }[] | undefined,
  now: Date = new Date(),
): { bs_year: number; count: number }[] {
  const current = currentBsYear(now);
  if (current === null) return [];
  const totals = new Map<number, number>();
  for (const row of rows ?? []) {
    if (typeof row.bs_year !== "number" || row.bs_year <= current) continue;
    const count = typeof row.count === "number" ? row.count : 0;
    totals.set(row.bs_year, (totals.get(row.bs_year) ?? 0) + count);
  }
  return [...totals.entries()]
    .sort(([a], [b]) => a - b)
    .map(([bs_year, count]) => ({ bs_year, count }));
}

/**
 * Full, calendar-marked year label for tooltips and screen readers — "BS 2081
 * (AD 2024/25)", and in Nepali "वि.सं. 2081 (सन् 2024/25)".
 *
 * Chart ticks and column headers stay bare numbers (a marker on all 25 of them
 * is noise); the calendar is declared once in the section heading and spelled
 * out in full here, where a reader who needs the Gregorian anchor goes looking.
 */
export function bsYearWithAd(bsYear: number, t: TFunction): string {
  return t("dataQuality.courtCases.yearLabel", "BS {{bs}} (AD {{ad}})", {
    bs: bsYear,
    ad: adSpanForBsYear(bsYear),
  });
}

/**
 * Percentage computed from raw counts and TRUNCATED, not rounded, so an
 * incomplete figure can never read as a clean 100%. The live API's own
 * pre-computed completeness values round (e.g. 1,610,701 / 1,610,771 up to
 * 100.0); computing from the counts and truncating shows the honest 99.99.
 * Shared by every section that displays a completeness percentage, so the
 * same metric never shows a different, more-rounded number in one section
 * than another.
 */
export function truncPct(part: number, whole: number): number {
  if (!whole) return 0;
  return Math.floor((part / whole) * 10000) / 100;
}

/**
 * BreakdownBar's height for `rows` bars. Shared by BreakdownBar (the
 * pre-rendered placeholder) and BreakdownBarChart (the drawn chart) so the two
 * can never disagree and shift the layout when the chart arrives.
 */
export function breakdownBarHeight(rows: number): number {
  return rows * 44 + 24;
}
