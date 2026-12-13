// SPDX-License-Identifier: Hippocratic-3.0
/**
 * The public consultation pages moved to nrn.jawafdehi.org (2026-12-13), along with
 * everything else about Non-Resident Nepalis. jawafdehi.org answers every old
 * /consultations address with a 301 to the same path and query there. The browser
 * keeps the #fragment itself, so an old link to one issue (#NRN-12) still lands on it.
 *
 * Moderation stays in /admin/consultations, which is not under /consultations.
 */
export const NRN_ORIGIN = "https://nrn.jawafdehi.org";

export const nrnConsultationUrl = (slug: string) => `${NRN_ORIGIN}/consultations/${slug}/`;

/** The nrn URL for an old /consultations address, or null when the path is not one. */
export function consultationRedirectTarget(pathname: string, search: string): string | null {
  if (pathname !== "/consultations" && !pathname.startsWith("/consultations/")) return null;
  return `${NRN_ORIGIN}${pathname}${search && search !== "?" ? search : ""}`;
}
