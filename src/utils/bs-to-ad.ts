/**
 * BS to AD conversion for the volunteer form date picker.
 *
 * Split from bs-calendar.ts to ensure this code is only bundled in the
 * VolunteerApply lazy chunk and not the initial bundle.
 */

import bs from 'bikram-sambat';
import { normalizeBSDateString } from './bs-calendar';

const BS_DATE_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Convert a BS "YYYY-MM-DD" string to a Gregorian "YYYY-MM-DD" string. Returns
 * null on any invalid/out-of-range input so callers can leave the pair alone.
 */
export function bsStringToADString(bsDate: string | null | undefined): string | null {
  if (!bsDate) return null;
  const normalized = normalizeBSDateString(bsDate);
  if (!normalized) return null;
  const m = BS_DATE_RE.exec(normalized);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  try {
    const r = bs.toGreg(year, month, day);
    return `${r.year}-${pad(r.month)}-${pad(r.day)}`;
  } catch {
    return null;
  }
}
