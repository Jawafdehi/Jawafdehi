// The issues page (R12, R13): the problems in Jawafdehi's analysis as a list, and
// the issues the public adds. Pure helpers, kept apart from the page for tests.
import type { ConsultationComment } from "@/types/consultation";
import type { AnalysisClause, AnalysisProblem, Outcome } from "@/types/consultation-analysis";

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
