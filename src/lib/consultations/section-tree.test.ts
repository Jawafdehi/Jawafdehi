import { describe, expect, it } from "vitest";

import type { ConsultationSection } from "@/types/consultation";
import { anchorFromHash, approvedCommentCount, buildSectionTree, daysLeft, sectionDomId } from "./section-tree";

const s = (anchor: string, parent: string | null = null): ConsultationSection => ({
  anchor,
  parent,
  number: "",
  ref: anchor,
  heading: "",
  topic: "",
  body_md: "",
  page_no: 1,
  comment_count: 0,
});

describe("buildSectionTree", () => {
  it("nests children under parents and keeps document order", () => {
    const tree = buildSectionTree([s("1"), s("3"), s("3.1", "3"), s("3.2", "3"), s("3.2.4", "3.2")]);
    expect(tree.map((n) => n.anchor)).toEqual(["1", "3"]);
    expect(tree[1].children.map((n) => n.anchor)).toEqual(["3.1", "3.2"]);
    expect(tree[1].children[1].children[0].anchor).toBe("3.2.4");
    expect(tree[1].children[1].children[0].depth).toBe(2);
  });

  it("keeps the draft's numbering gaps as given, never renumbering", () => {
    // Clause 3 of the MoFA NRN bill goes (१), (२), then (५).
    const tree = buildSectionTree([s("3"), s("3.1", "3"), s("3.2", "3"), s("3.5", "3")]);
    expect(tree[0].children.map((n) => n.anchor)).toEqual(["3.1", "3.2", "3.5"]);
  });

  it("treats a section whose parent is missing as top level", () => {
    const tree = buildSectionTree([s("1"), s("9.1", "9")]);
    expect(tree.map((n) => n.anchor)).toEqual(["1", "9.1"]);
    expect(tree[1].depth).toBe(0);
  });

  it("returns an empty tree for no sections", () => {
    expect(buildSectionTree([])).toEqual([]);
  });
});

describe("anchors", () => {
  it("round-trips the dom id through the url hash", () => {
    expect(anchorFromHash(`#${sectionDomId("3.10.17ga")}`)).toBe("3.10.17ga");
  });

  it("ignores hashes that are not section links", () => {
    expect(anchorFromHash("#top")).toBeNull();
    expect(anchorFromHash("")).toBeNull();
    expect(anchorFromHash("#s-")).toBeNull();
  });
});

describe("daysLeft", () => {
  // Deadline 2026-12-09 ends at 23:59:59 in Nepal = 18:14:59 UTC.
  it("counts whole days left before the deadline day ends in Nepal", () => {
    expect(daysLeft("2026-12-09", new Date("2026-12-03T06:00:00Z"))).toBe(6);
  });

  it("is 0 on the last day and -1 after it", () => {
    expect(daysLeft("2026-12-09", new Date("2026-12-09T10:00:00Z"))).toBe(0);
    expect(daysLeft("2026-12-09", new Date("2026-12-09T18:20:00Z"))).toBe(-1);
  });

  it("is -1 for a malformed date", () => {
    expect(daysLeft("not-a-date")).toBe(-1);
  });
});

describe("approvedCommentCount", () => {
  it("adds the whole-document comments to every section's", () => {
    const sections = [{ comment_count: 2 }, { comment_count: 0 }, { comment_count: 3 }] as ConsultationSection[];
    expect(approvedCommentCount({ document_comment_count: 4, sections })).toBe(9);
  });
});
