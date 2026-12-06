import { describe, expect, it } from "vitest";

import analysisJson from "@/data/consultation-analyses/mofa-nrn-amendment-2083.json";
import type { ConsultationComment } from "@/types/consultation";
import type { ConsultationAnalysis } from "@/types/consultation-analysis";
import { clauseAnchor, filterProblems, lawPath, linkLaws, unmatchedIssues } from "./issues";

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

describe("laws in the archive", () => {
  const laws = {
    "श्रम ऐन": { name_ne: "श्रम ऐन, २०७४", material: "https://jawafdehi.org/material/legal_corpus/lawcommission-13309" },
    "NRN ऐन": { name_ne: "गैरआवासीय नेपाली सम्बन्धी ऐन, २०६४", material: "https://jawafdehi.org/material/legal_corpus/lawcommission-12591" },
    "सवारी ऐन": { name_ne: "सवारी तथा यातायात व्यवस्था ऐन, २०४९", material: null },
  };

  it("turns a material IRI into a site path, only for ours", () => {
    expect(lawPath(laws["श्रम ऐन"])).toBe("/material/legal_corpus/lawcommission-13309");
    expect(lawPath(laws["सवारी ऐन"])).toBeNull();
    expect(lawPath(undefined)).toBeNull();
    expect(lawPath({ name_ne: "x", material: "https://evil.example/material/x" })).toBeNull();
    expect(lawPath({ name_ne: "x", material: "not a url" })).toBeNull();
  });

  it("links the laws that are in the archive and leaves the rest as text", () => {
    expect(linkLaws("श्रम ऐन ५ र सवारी ऐन १५(४) अनि NRN ऐन।", laws)).toEqual([
      { text: "श्रम ऐन", law: "श्रम ऐन", href: "/material/legal_corpus/lawcommission-13309" },
      " ५ र सवारी ऐन १५(४) अनि ",
      { text: "NRN ऐन", law: "NRN ऐन", href: "/material/legal_corpus/lawcommission-12591" },
      "।",
    ]);
    expect(linkLaws("कुनै ऐन छैन", laws)).toEqual(["कुनै ऐन छैन"]);
    expect(linkLaws("श्रम ऐन", undefined)).toEqual(["श्रम ऐन"]);
  });

  it("knows a law for every act the analysis's clauses amend", () => {
    const data = analysisJson as unknown as ConsultationAnalysis;
    for (const c of data.clauses) expect(data.laws?.[c.act]).toBeDefined();
  });
});
