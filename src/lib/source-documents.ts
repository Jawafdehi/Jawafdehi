/**
 * Source-document figures for /data-quality, told from the reader's side: how
 * many documents the archive holds, how many of those have a source file (PDF
 * etc.), and of those, how many anyone can open now and how many are private
 * for now (staff only, until personal details are redacted). Served
 * precomputed by `GET /api/statistics/source-documents/`.
 *
 * The API also serves pipeline detail (withheld reasons, how a copy was
 * redacted, transcript and OCR state). That stays in the API for staff; the
 * public section reads only `total`, `cases` and `pdf`.
 *
 * Every rule the section applies lives here (the component only renders), so
 * the shape check, the sums and the percentages are unit-tested in one place.
 */
import { adStringToBSString, formatBSString } from "@/utils/bs-calendar";

/** The API's public-file states; mutually exclusive, they sum to `total`. */
export const PDF_STATES = [
  "redacted",
  "withheld",
  "not_yet_redacted",
  "publisher_hosted",
  "no_file",
] as const;
export type PdfState = (typeof PDF_STATES)[number];

export const SCOPES = ["published_cases", "archive"] as const;
export type Scope = (typeof SCOPES)[number];

export interface SourceDocBlock {
  total: number;
  cases: number | null;
  pdf: Record<PdfState, number>;
}

export interface SourceDocStats {
  as_of: string;
  scopes: Record<Scope, SourceDocBlock>;
}

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

function isBlock(value: unknown): value is SourceDocBlock {
  if (!value || typeof value !== "object") return false;
  const b = value as Record<string, unknown>;
  const pdf = b.pdf as Record<string, unknown> | undefined;
  return (
    isCount(b.total) &&
    (b.cases === null || isCount(b.cases)) &&
    !!pdf &&
    typeof pdf === "object" &&
    PDF_STATES.every((k) => isCount(pdf[k])) &&
    // The states are exclusive; if they don't add up, the figures drawn from them wouldn't either.
    PDF_STATES.reduce((sum, k) => sum + (pdf[k] as number), 0) === b.total
  );
}

/**
 * The payload when it is complete enough to draw, else null. The API and this
 * app deploy independently, so an older API (404), an empty snapshot (503) or
 * a shape we do not know must hide the section rather than draw zeros that
 * read as facts.
 */
export function parseSourceDocStats(value: unknown): SourceDocStats | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const scopes = v.scopes as Record<string, unknown> | undefined;
  if (typeof v.as_of !== "string" || !scopes) return null;
  if (!SCOPES.every((s) => isBlock(scopes[s]))) return null;
  return value as SourceDocStats;
}

/**
 * What a reader can do with the documents in scope.
 *
 *   total    = withFile + noFile
 *   withFile = isPublic + isPrivate
 *   isPublic = redacted + publisherLink + notYetRedacted
 *
 * - redacted: we publish our own copy with personal details removed.
 * - publisherLink: we link the file on the issuing body's own website.
 * - notYetRedacted: our copy is public but not redacted yet. Normally 0; the
 *   section names it only when it isn't, so the sum stays honest.
 * - isPrivate: the file is held back (staff only) until it can be redacted.
 */
export interface AccessCounts {
  total: number;
  noFile: number;
  withFile: number;
  isPublic: number;
  isPrivate: number;
  redacted: number;
  publisherLink: number;
  notYetRedacted: number;
}

export function accessCounts(block: SourceDocBlock): AccessCounts {
  const { redacted, withheld, not_yet_redacted, publisher_hosted, no_file } = block.pdf;
  const isPublic = redacted + publisher_hosted + not_yet_redacted;
  return {
    total: block.total,
    noFile: no_file,
    withFile: isPublic + withheld,
    isPublic,
    isPrivate: withheld,
    redacted,
    publisherLink: publisher_hosted,
    notYetRedacted: not_yet_redacted,
  };
}

/** Share of `whole`, rounded DOWN to one decimal so a gap never rounds away. */
export function sharePct(part: number, whole: number): number {
  if (!whole || whole <= 0) return 0;
  return Math.floor((part / whole) * 1000) / 10;
}

/**
 * The snapshot date as the reader's calendar writes it: Bikram Sambat in
 * Nepali ("२०८३ मंसिर ११"), a plain day-month-year in English. Read in
 * Nepal time, since that is the day the figures describe for most readers.
 */
export function formatAsOf(iso: string, language: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kathmandu",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  if (language.startsWith("ne")) {
    return formatBSString(adStringToBSString(ymd)) ?? ymd;
  }
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kathmandu",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}
