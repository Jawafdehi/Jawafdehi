// Jawafdehi's analysis of a consultation draft: which consultations have one, how
// to load it, and the pure scoring and layout behind its charts.
import type { AnalysisProblem, ConsultationAnalysis, Outcome } from "@/types/consultation-analysis";

type Loader = () => Promise<ConsultationAnalysis>;

// One entry per consultation with an analysis. Each file is its own chunk, so the
// draft page pays nothing for it until a reader opens the analysis.
const ANALYSES: Record<string, Loader> = {
  "mofa-nrn-amendment-2083": () =>
    import("@/data/consultation-analyses/mofa-nrn-amendment-2083.json").then(
      (m) => m.default as unknown as ConsultationAnalysis,
    ),
};

export const ANALYSIS_SEGMENT = "jawafdehi-analysis";

export function hasAnalysis(slug: string): boolean {
  return Object.prototype.hasOwnProperty.call(ANALYSES, slug);
}

/** The analysis for a slug, or null when there is none. */
export function loadAnalysis(slug: string): Promise<ConsultationAnalysis | null> {
  return hasAnalysis(slug) ? ANALYSES[slug]() : Promise.resolve(null);
}

export const consultationPath = (slug: string) => `/consultations/${slug}/`;
export const analysisPath = (slug: string) => `/consultations/${slug}/${ANALYSIS_SEGMENT}/`;
export const issuesPath = (slug: string) => `/consultations/${slug}/issues/`;

/** Display order everywhere: best outcome first. */
export const OUTCOMES: readonly Outcome[] = ["solved", "partial", "worse", "untouched"];

export type OutcomeCounts = Record<Outcome, number>;

export function tally(outcomes: readonly Outcome[]): OutcomeCounts {
  const counts: OutcomeCounts = { solved: 0, partial: 0, worse: 0, untouched: 0 };
  for (const o of outcomes) counts[o] += 1;
  return counts;
}

/**
 * How many points a partial fix and a change for the worse are worth. A full
 * solution is always 1 and an untouched problem 0; the other two are a judgement
 * the reader can change on the page.
 */
export interface ScoreWeights {
  partial: number;
  worse: number;
}

export const DEFAULT_WEIGHTS: ScoreWeights = { partial: 0.5, worse: 0 };

/** Mean points per problem, 0 to 1 (below 0 only when `worse` is negative). 0 for no problems. */
export function solutionScore(counts: OutcomeCounts, weights: ScoreWeights = DEFAULT_WEIGHTS): number {
  const n = counts.solved + counts.partial + counts.worse + counts.untouched;
  if (n === 0) return 0;
  return (counts.solved + weights.partial * counts.partial + weights.worse * counts.worse) / n;
}

/** Problems sorted best outcome first, keeping their order within an outcome. */
export function byOutcome<T extends { outcome: Outcome }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => OUTCOMES.indexOf(a.outcome) - OUTCOMES.indexOf(b.outcome));
}

export interface FlowNode {
  id: string;
  y: number;
  height: number;
  count: number;
}

export interface FlowBand {
  category: string;
  outcome: Outcome;
  count: number;
  /** Top of the band where it leaves its category. */
  y0: number;
  /** Top of the band where it reaches its outcome. */
  y1: number;
  height: number;
}

export interface FlowLayout {
  categories: FlowNode[];
  outcomes: FlowNode[];
  bands: FlowBand[];
  height: number;
}

/**
 * A two-column flow (Sankey) from problem categories to outcomes. Every problem
 * is `unit` tall on both sides, so a band's thickness is its problem count. The
 * shorter column is centred against the taller one.
 */
export function flowLayout(
  problems: readonly AnalysisProblem[],
  categoryOrder: readonly string[],
  { unit = 7, gapLeft = 10, gapRight = 22, top = 20 } = {},
): FlowLayout {
  const per = new Map(categoryOrder.map((c) => [c, tally(problems.filter((p) => p.category === c).map((p) => p.outcome))]));
  const total = tally(problems.map((p) => p.outcome));
  const cats = categoryOrder.filter((c) => problems.some((p) => p.category === c));
  const outs = OUTCOMES.filter((o) => total[o] > 0);
  const hLeft = problems.length * unit + gapLeft * Math.max(0, cats.length - 1);
  const hRight = problems.length * unit + gapRight * Math.max(0, outs.length - 1);
  const tall = Math.max(hLeft, hRight);

  const categories: FlowNode[] = [];
  let y = top + (tall - hLeft) / 2;
  for (const c of cats) {
    const count = problems.filter((p) => p.category === c).length;
    categories.push({ id: c, y, height: count * unit, count });
    y += count * unit + gapLeft;
  }
  const outcomes: FlowNode[] = [];
  y = top + (tall - hRight) / 2;
  for (const o of outs) {
    outcomes.push({ id: o, y, height: total[o] * unit, count: total[o] });
    y += total[o] * unit + gapRight;
  }

  const leftUsed = new Map(categories.map((n) => [n.id, 0]));
  const rightUsed = new Map(outcomes.map((n) => [n.id, 0]));
  const bands: FlowBand[] = [];
  for (const c of categories) {
    for (const o of outcomes) {
      const count = per.get(c.id)?.[o.id as Outcome] ?? 0;
      if (!count) continue;
      const height = count * unit;
      bands.push({
        category: c.id,
        outcome: o.id as Outcome,
        count,
        y0: c.y + (leftUsed.get(c.id) ?? 0),
        y1: o.y + (rightUsed.get(o.id) ?? 0),
        height,
      });
      leftUsed.set(c.id, (leftUsed.get(c.id) ?? 0) + height);
      rightUsed.set(o.id, (rightUsed.get(o.id) ?? 0) + height);
    }
  }
  return { categories, outcomes, bands, height: tall + top * 2 };
}
