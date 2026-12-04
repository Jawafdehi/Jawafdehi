import { describe, expect, it } from "vitest";

import analysisJson from "@/data/consultation-analyses/mofa-nrn-amendment-2083.json";
import type { ConsultationComment } from "@/types/consultation";
import type { ConsultationAnalysis } from "@/types/consultation-analysis";
import { clauseAnchor, filterProblems, unmatchedIssues } from "./issues";

const analysis = analysisJson as unknown as ConsultationAnalysis;

describe("clauseAnchor", () => {
  const anchors = new Set(["2", "2.1", "3", "3.7", "5"]);

  it("reads the draft's Nepali numbering, before the target Act's", () => {
    expect(clauseAnchor({ section: "३(७) — १०(१क)" }, anchors)).toBe("3.7");
    expect(clauseAnchor({ section: "२(१)" }, anchors)).toBe("2.1");
    expect(clauseAnchor({ section: "५" }, anchors)).toBe("5");
  });

  it("falls back to the clause, and never links to a section that does not exist", () => {
    expect(clauseAnchor({ section: "३(९)" }, anchors)).toBe("3");
    expect(clauseAnchor({ section: "९(१)" }, anchors)).toBeNull();
    expect(clauseAnchor({ section: "नयाँ दफा" }, anchors)).toBeNull();
  });
});

describe("filterProblems", () => {
  it("filters the 58 problems by outcome", () => {
    expect(filterProblems(analysis.problems, "all", "")).toHaveLength(58);
    expect(filterProblems(analysis.problems, "solved", "")).toHaveLength(10);
    expect(filterProblems(analysis.problems, "worse", "").map((p) => p.code)).toEqual(["NRN-17"]);
  });

  it("searches code, name and text, case-insensitively", () => {
    expect(filterProblems(analysis.problems, "all", "nrn-01").map((p) => p.code)).toEqual(["NRN-01"]);
    const found = filterProblems(analysis.problems, "all", "अपुताली");
    expect(found.length).toBeGreaterThan(0);
    expect(filterProblems(analysis.problems, "all", "zzz-nothing")).toEqual([]);
  });
});

describe("unmatchedIssues", () => {
  const issue = (id: number, extra: Partial<ConsultationComment>): ConsultationComment => ({
    id,
    kind: "issue",
    section: null,
    title: `t${id}`,
    display_name: null,
    anonymous: true,
    country: "",
    suggestion: "",
    justification: "",
    status: "approved",
    created_at: "2026-12-03T10:00:00Z",
    mine: false,
    problem_code: "",
    ...extra,
  });

  it("lists new approved issues and the reader's own, not ones matched to a listed problem", () => {
    const shown = unmatchedIssues([
      issue(1, {}),
      issue(2, { problem_code: "NRN-12" }),
      issue(3, { status: "pending", mine: true }),
      issue(4, { status: "pending" }),
      issue(5, { problem_code: "NRN-12", mine: true }),
    ]);
    expect(shown.map((i) => i.id)).toEqual([1, 3, 5]);
  });
});
