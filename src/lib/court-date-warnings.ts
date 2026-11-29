// SPDX-License-Identifier: Hippocratic-3.0
/**
 * Court-register dates that cannot be true: a registration or verdict date
 * after today (BS 2680, 2981, 2507 appear on prod, typos in the court's own
 * register). We keep the date as the court wrote it, but never show it as
 * fact: pages flag it instead, and summaries leave it out.
 *
 * The API marks these in `date_warnings` (`registration_date_future`,
 * `verdict_date_future`); an API older than that field is covered by the same
 * check done here, so either side can deploy first.
 */
import type { CourtCase } from "@/types/jds";
import { currentBsYear } from "@/lib/data-quality";
import { normalizeBSDateString } from "@/utils/bs-calendar";

export type CourtDateField = "registration" | "verdict";

/** Today in Nepal as "YYYY-MM-DD" (AD), the day court dates are compared against. */
function todayInNepal(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kathmandu",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * The court's raw BS string when that date lies in the future, else null.
 * A date counts as future when the API says so, its AD date is after today,
 * or its BS year is after the current BS year (the typo rows have no AD date
 * at all, since an impossible BS date doesn't convert).
 */
export function futureCourtDate(
  courtCase: Partial<Pick<
    CourtCase,
    "registration_date_bs" | "registration_date_ad" | "verdict_date_bs" | "verdict_date_ad" | "date_warnings"
  >>,
  field: CourtDateField,
  now: Date = new Date(),
): string | null {
  const bs = (field === "registration" ? courtCase.registration_date_bs : courtCase.verdict_date_bs)?.trim() || null;
  const ad = field === "registration" ? courtCase.registration_date_ad : courtCase.verdict_date_ad;
  const flagged = courtCase.date_warnings?.includes(`${field}_date_future`) ?? false;
  const adFuture = !!ad && ad.slice(0, 10) > todayInNepal(now);
  const year = Number((normalizeBSDateString(bs) ?? bs ?? "").slice(0, 4));
  const current = currentBsYear(now);
  const bsFuture = Number.isFinite(year) && year > 0 && current !== null && year > current;
  if (!flagged && !adFuture && !bsFuture) return null;
  return bs ?? ad ?? null;
}
