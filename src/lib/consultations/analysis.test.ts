import { describe, expect, it } from "vitest";
import fc from "fast-check";

import type { AnalysisProblem, Outcome } from "@/types/consultation-analysis";
import {
  analysisPath,
  byOutcome,
  consultationPath,
  flowLayout,
  hasAnalysis,
  loadAnalysis,
  OUTCOMES,
  solutionScore,
  tally,
} from "./analysis";

const p = (code: string, category: string, outcome: Outcome): AnalysisProblem => ({
  code,
  category,
  name: code,
  outcome,
  impact: "",
  suggestion: "",
});

describe("registry", () => {
  it("knows the MoFA NRN amendment and nothing else", () => {
    expect(hasAnalysis("mofa-nrn-amendment-2083")).toBe(true);
    expect(hasAnalysis("constructor")).toBe(false);
    expect(hasAnalysis("some-other-draft")).toBe(false);
  });

  it("builds both page paths with a trailing slash", () => {
    expect(consultationPath("mofa-nrn")).toBe("/consultations/mofa-nrn/");
    expect(analysisPath("mofa-nrn")).toBe("/consultations/mofa-nrn/jawafdehi-analysis/");
  });

  it("resolves null for a consultation without an analysis", async () => {
    await expect(loadAnalysis("nope")).resolves.toBeNull();
  });

  it("ships an analysis whose links all point at real problems", async () => {
    const a = await loadAnalysis("mofa-nrn-amendment-2083");
    expect(a).not.toBeNull();
    const codes = new Set(a!.problems.map((x) => x.code));
    const cats = new Set(a!.categories.map((c) => c.code));
    expect(a!.problems).toHaveLength(58);
    for (const prob of a!.problems) {
      expect(cats.has(prob.category)).toBe(true);
      expect(OUTCOMES).toContain(prob.outcome);
    }
    for (const c of a!.clauses) for (const code of c.problems) expect(codes.has(code)).toBe(true);
    for (const t of a!.topics) {
      expect(t.bill).toHaveLength(a!.groups.length);
      expect(t.after).toHaveLength(a!.groups.length);
    }
    // The headline of the analysis: 10 solved, 24 partial, 1 worse, 23 untouched.
    expect(tally(a!.problems.map((x) => x.outcome))).toEqual({ solved: 10, partial: 24, worse: 1, untouched: 23 });
  });
});

describe("solutionScore", () => {
  it("counts solved as 1, partial by weight, untouched as 0", () => {
    const c = tally(["solved", "partial", "untouched", "untouched"]);
    expect(solutionScore(c)).toBeCloseTo(1.5 / 4);
    expect(solutionScore(c, { partial: 0.25, worse: 0 })).toBeCloseTo(1.25 / 4);
  });

  it("can penalise a change for the worse", () => {
    expect(solutionScore(tally(["solved", "worse"]), { partial: 0.5, worse: -1 })).toBe(0);
  });

  it("is 0 for no problems", () => {
    expect(solutionScore(tally([]))).toBe(0);
  });

  it("stays within [0, 1] for non-negative weights", () => {
    const outcome = fc.constantFrom<Outcome>(...OUTCOMES);
    fc.assert(
      fc.property(fc.array(outcome), fc.double({ min: 0, max: 1, noNaN: true }), (list, w) => {
        const s = solutionScore(tally(list), { partial: w, worse: 0 });
        return s >= 0 && s <= 1;
      }),
    );
  });
});

describe("byOutcome", () => {
  it("puts solved first and untouched last, stable within an outcome", () => {
    const sorted = byOutcome([p("a", "G", "untouched"), p("b", "G", "solved"), p("c", "G", "worse"), p("d", "G", "solved")]);
    expect(sorted.map((x) => x.code)).toEqual(["b", "d", "c", "a"]);
  });
});

describe("flowLayout", () => {
  const problems = [
    p("1", "A", "solved"),
    p("2", "A", "untouched"),
    p("3", "B", "partial"),
    p("4", "B", "partial"),
    p("5", "B", "untouched"),
  ];

  it("gives each band a thickness of count × unit", () => {
    const l = flowLayout(problems, ["A", "B"], { unit: 10 });
    expect(l.bands.map((b) => [b.category, b.outcome, b.height])).toEqual([
      ["A", "solved", 10],
      ["A", "untouched", 10],
      ["B", "partial", 20],
      ["B", "untouched", 10],
    ]);
  });

  it("stacks bands without overlap on both sides", () => {
    const l = flowLayout(problems, ["A", "B"], { unit: 10 });
    const untouched = l.bands.filter((b) => b.outcome === "untouched");
    expect(untouched[1].y1).toBe(untouched[0].y1 + untouched[0].height);
    const b = l.bands.filter((x) => x.category === "B");
    expect(b[1].y0).toBe(b[0].y0 + b[0].height);
  });

  it("drops empty categories and outcomes", () => {
    const l = flowLayout(problems, ["A", "Z", "B"]);
    expect(l.categories.map((n) => n.id)).toEqual(["A", "B"]);
    expect(l.outcomes.map((n) => n.id)).toEqual(["solved", "partial", "untouched"]);
  });

  it("conserves problems: every node's bands add up to its count", () => {
    const outcome = fc.constantFrom<Outcome>(...OUTCOMES);
    const cat = fc.constantFrom("A", "B", "C");
    fc.assert(
      fc.property(fc.array(fc.tuple(cat, outcome), { minLength: 1, maxLength: 60 }), (rows) => {
        const list = rows.map(([c, o], i) => p(String(i), c, o));
        const l = flowLayout(list, ["A", "B", "C"], { unit: 1 });
        const sumBy = (key: "category" | "outcome", id: string) =>
          l.bands.filter((b) => b[key] === id).reduce((s, b) => s + b.count, 0);
        return (
          l.categories.every((n) => sumBy("category", n.id) === n.count) &&
          l.outcomes.every((n) => sumBy("outcome", n.id) === n.count)
        );
      }),
    );
  });
});
