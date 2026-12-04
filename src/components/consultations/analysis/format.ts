// Colours, formatting and small derivations shared by the analysis views. Kept
// apart from AnalysisViews.tsx so that file exports only components.
import { solutionScore, tally, type ScoreWeights } from "@/lib/consultations/analysis";
import type { AnalysisProblem, ConsultationAnalysis, Outcome, TopicStatus } from "@/types/consultation-analysis";

// Semantic colours from the site tokens (index.css), so both themes hold.
// Untouched is a tinted neutral, not --border, so an empty square still reads.
export const OUTCOME_FILL: Record<TopicStatus, string> = {
  solved: "hsl(var(--success))",
  partial: "hsl(var(--chart-5))",
  worse: "hsl(var(--danger))",
  untouched: "hsl(var(--muted-foreground) / 0.3)",
  has: "hsl(var(--chart-1))",
};
/** Lines and node bars for "untouched" need more weight than a fill. */
export const OUTCOME_STROKE: Record<Outcome, string> = { ...OUTCOME_FILL, untouched: "hsl(var(--muted-foreground))" };

/** Formatting supplied by the page, so these views never decide the language. */
export interface Fmt {
  num: (n: number) => string;
  pct: (x: number) => string;
  category: (code: string) => string;
  group: (i: number) => string;
  outcome: (o: TopicStatus) => string;
  problems: (n: number) => string;
}

export interface Cell {
  id: string;
  outcome: Outcome;
  label: string;
}

export const problemCell = (p: AnalysisProblem, fmt: Fmt): Cell => ({
  id: `problem:${p.code}`,
  outcome: p.outcome,
  label: `${p.code} ${p.name}: ${fmt.outcome(p.outcome)}`,
});

export function topScoringCategories(analysis: ConsultationAnalysis, weights: ScoreWeights) {
  const scored = analysis.categories
    .map((c) => ({ code: c.code, score: solutionScore(tally(analysis.problems.filter((p) => p.category === c.code).map((p) => p.outcome)), weights) }))
    .sort((a, b) => b.score - a.score);
  return { top: scored[0], bottom: scored[scored.length - 1] };
}

