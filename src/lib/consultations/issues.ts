// The issues page (R12, R13): the problems in Jawafdehi's analysis as a list, and
// the issues the public adds. Pure helpers, kept apart from the page for tests.
import type { ConsultationComment } from "@/types/consultation";
import type { AnalysisClause, AnalysisLaw, AnalysisProblem, Outcome } from "@/types/consultation-analysis";

const NE_DIGITS = "०१२३४५६७८९";

function toAsciiDigits(s: string): string {
  return s.replace(/[०-९]/g, (d) => String(NE_DIGITS.indexOf(d)));
}

/**
 * The draft section a clause of the analysis points at, as an anchor on the
 * draft page: "३(७) — १०(१क)" → "3.7", "५" → "5". Null when the reference does
 * not parse or the draft has no such section (the caller passes the anchors it
 * has), so a link is only ever made to a section that exists.
 */
export function clauseAnchor(clause: Pick<AnalysisClause, "section">, anchors: ReadonlySet<string>): string | null {
  const head = toAsciiDigits(clause.section.split("—")[0].trim());
  const m = /^(\d+)\s*(?:\((\d+)\))?/.exec(head);
  if (!m) return null;
  const anchor = m[2] ? `${m[1]}.${m[2]}` : m[1];
  if (anchors.has(anchor)) return anchor;
  return anchors.has(m[1]) ? m[1] : null;
}

export type OutcomeFilter = Outcome | "all";

/** Problems with the chosen outcome whose code, name, impact or suggestion contain `query`. */
export function filterProblems(
  problems: readonly AnalysisProblem[],
  outcome: OutcomeFilter,
  query: string,
): AnalysisProblem[] {
  const q = query.trim().toLowerCase();
  return problems.filter(
    (p) =>
      (outcome === "all" || p.outcome === outcome) &&
      (!q || [p.code, p.name, p.impact, p.suggestion].some((s) => s.toLowerCase().includes(q))),
  );
}

/**
 * The public issues to list under "raised by the public": approved ones that a
 * moderator did not match to a listed problem (those count on that problem
 * instead), plus the reader's own, whatever their state, so they can see theirs.
 */
export function unmatchedIssues(issues: readonly ConsultationComment[]): ConsultationComment[] {
  return issues.filter((i) => i.mine || (i.status === "approved" && !i.problem_code));
}

/**
 * The site path of a law's archive page, from its material IRI
 * ("https://jawafdehi.org/material/legal_corpus/x" → "/material/legal_corpus/x"),
 * or null when the law is not in the archive or the IRI is not one of ours.
 */
export function lawPath(law: AnalysisLaw | undefined): string | null {
  if (!law?.material) return null;
  try {
    const url = new URL(law.material);
    return url.hostname === "jawafdehi.org" && url.pathname.startsWith("/material/") ? url.pathname : null;
  } catch {
    return null;
  }
}

export type LawTextPart = string | { text: string; law: string; href: string };

/**
 * Splits a text at the short names of the laws that are in the archive, so the
 * page can link them ("सवारी ऐन १५(४) …"). Only the exact names in `laws` match,
 * longest first; a law without an archive page stays plain text.
 */
export function linkLaws(text: string, laws: Readonly<Record<string, AnalysisLaw>> | undefined): LawTextPart[] {
  const linkable = Object.entries(laws ?? {})
    .map(([name, law]) => [name, lawPath(law)] as const)
    .filter((e): e is readonly [string, string] => e[1] !== null)
    .sort((a, b) => b[0].length - a[0].length);
  if (linkable.length === 0) return [text];
  const href = new Map(linkable);
  const escaped = linkable.map(([name]) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts: LawTextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(new RegExp(escaped.join("|"), "g"))) {
    const at = m.index ?? 0;
    if (at > last) parts.push(text.slice(last, at));
    parts.push({ text: m[0], law: m[0], href: href.get(m[0]) as string });
    last = at + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
