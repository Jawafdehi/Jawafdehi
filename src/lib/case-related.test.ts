import { describe, expect, it } from "vitest";

import { groupCount, hash32, mergeRelated, relatedGroups, relatedPage, sliceSizes } from "./case-related";

describe("relatedGroups", () => {
  const kailali = { nes_id: "https://jawafdehi.org/entity/location/district/kailali-np0771", display_name: "Kailali" };
  const doti = { nes_id: "https://jawafdehi.org/entity/location/district/doti-np0770", display_name: "Doti" };
  const person = { nes_id: "https://jawafdehi.org/entity/person/krishna-prasad-jaisi", display_name: "कृष्ण प्रसाद जैसी" };

  it("takes the charge, the first district by name and the offence type", () => {
    expect(
      relatedGroups({ tags: ["bribery", "kailali"], offence_type: "CORRUPTION", entities: [person, kailali, doti] }),
    ).toEqual([{ tags: ["bribery"] }, { district: ["Doti"] }, { case_type: ["CORRUPTION"] }]);
  });

  it("copes with no tags, places or type", () => {
    expect(relatedGroups({ tags: null, entities: [person], case_type: "BRIBERY" })).toEqual([{ case_type: ["BRIBERY"] }]);
    expect(relatedGroups({})).toEqual([]);
  });
});

describe("groupCount", () => {
  it("reads the group's facet bucket, or 0", () => {
    const facets = { tags: [{ name: "bribery", count: 966 }], district: [{ name: "Doti", count: 12 }] };
    expect(groupCount({ tags: ["bribery"] }, facets)).toBe(966);
    expect(groupCount({ district: ["Doti"] }, facets)).toBe(12);
    expect(groupCount({ case_type: ["CORRUPTION"] }, facets)).toBe(0);
    expect(groupCount({ tags: ["bribery"] }, undefined)).toBe(0);
  });
});

describe("relatedPage", () => {
  it("is stable and inside the group", () => {
    const group = { tags: ["bribery"] };
    const page = relatedPage("dinesh-prasad-aryal-bribe-071-cr-0145", group, 966, 4);
    expect(page).toBe(relatedPage("dinesh-prasad-aryal-bribe-071-cr-0145", group, 966, 4));
    expect(page).toBeGreaterThanOrEqual(1);
    expect(page).toBeLessThanOrEqual(Math.ceil(966 / 4));
    expect(relatedPage("x", group, 0, 4)).toBe(1);
  });

  it("spreads cases across the group's pages", () => {
    const group = { tags: ["forged-documents"] };
    const pages = new Set(Array.from({ length: 400 }, (_, i) => relatedPage(`case-${i}`, group, 400, 4)));
    // 100 pages, 400 cases: a uniform spread hits most of them.
    expect(pages.size).toBeGreaterThan(80);
  });

  it("hash32 is FNV-1a", () => {
    expect(hash32("")).toBe(0x811c9dc5);
    expect(hash32("a")).toBe(0xe40c292c);
  });
});

describe("sliceSizes", () => {
  it("shares every slot out, the remainder to the last group", () => {
    expect(sliceSizes(3)).toEqual([3, 3, 4]);
    expect(sliceSizes(2)).toEqual([5, 5]);
    expect(sliceSizes(1)).toEqual([10]);
    expect(sliceSizes(0)).toEqual([]);
    for (const n of [1, 2, 3]) expect(sliceSizes(n).reduce((a, b) => a + b)).toBe(10);
  });
});

describe("mergeRelated", () => {
  it("drops the case itself and repeats, keeps group order, caps the list", () => {
    const row = (slug: string) => ({ slug });
    const merged = mergeRelated("self", [[row("a"), row("self"), row("b")], [row("b"), row("c")]], 3);
    expect(merged.map((r) => r.slug)).toEqual(["a", "b", "c"]);
  });
});
