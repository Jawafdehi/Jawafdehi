// SPDX-License-Identifier: Hippocratic-3.0
import { describe, expect, it } from "vitest";

import CASE_TAG_KINDS from "@/data/case-tag-kinds.json";
import CASE_TAGS from "@/data/case-tags.json";
import { BROWSE_STRINGS } from "@/i18n/lazy/browse";
import {
  CHARGES,
  DISTRICTS,
  HUB_MAX_PAGE,
  hubFilter,
  hubIntroFacts,
  hubLabel,
  hubPath,
  listedHubs,
  parseBrowsePath,
  scopeApplied,
} from "./browse-hubs";

describe("parseBrowsePath", () => {
  it.each([
    ["/browse/", "", "index"],
    ["/browse", "", "index"],
    ["/browse/", "?page=1", "index"],
    ["/browse/district/", "", "district-map"],
    ["/browse/district", "?d=kathmandu", "district-map"],
    ["/browse/office/survey/", "", { kind: "office", id: "survey", page: 1 }],
    ["/browse/charge/bribery/", "?page=3", { kind: "charge", id: "bribery", page: 3 }],
    ["/browse/district/kathmandu/", "?utm_source=fb", { kind: "district", id: "kathmandu", page: 1 }],
  ])("%s%s", (path, search, expected) => {
    expect(parseBrowsePath(path, search)).toEqual(expected);
  });

  it.each([
    ["/browse/office/school/", ""], // not an office kind we derive
    ["/browse/charge/kathmandu/", ""], // a place tag, not an offence
    ["/browse/charge/education/", ""], // a sector tag, not an offence
    ["/browse/district/atlantis/", ""],
    ["/browse/district/Kathmandu/", ""], // ids are lower-case
    ["/browse/office/", ""],
    ["/browse/charge/", ""], // only districts have a map
    ["/browse/district/", "?page=2"],
    ["/browse/office/survey/extra/", ""],
    ["/browse/charge/bribery/", "?page=0"],
    ["/browse/charge/bribery/", "?page=2&page=3"],
    ["/browse/charge/bribery/", `?page=${HUB_MAX_PAGE + 1}`],
    ["/browse/", "?page=2"],
    ["/search/", ""],
  ])("is not a hub: %s%s", (path, search) => {
    expect(parseBrowsePath(path, search)).toBeNull();
  });
});

describe("hubPath", () => {
  it("is slash-terminated and carries ?page= from page 2", () => {
    expect(hubPath("index")).toBe("/browse/");
    expect(hubPath("district-map")).toBe("/browse/district/");
    expect(hubPath({ kind: "office", id: "land-revenue", page: 1 })).toBe("/browse/office/land-revenue/");
    expect(hubPath({ kind: "district", id: "kathmandu", page: 2 })).toBe("/browse/district/kathmandu/?page=2");
  });

  it("round-trips through parseBrowsePath", () => {
    const hub = { kind: "charge", id: "forged-documents", page: 4 } as const;
    const url = new URL(hubPath(hub), "https://jawafdehi.org");
    expect(parseBrowsePath(url.pathname, url.search)).toEqual(hub);
  });
});

describe("the vocabularies", () => {
  it("charges are exactly the case_tags offence ids", () => {
    const offences = Object.entries(CASE_TAG_KINDS as Record<string, string>)
      .filter(([, kind]) => kind === "offence")
      .map(([id]) => id);
    expect(CHARGES).toEqual(offences);
    // The two copies of the vocabulary list the same ids.
    expect(Object.keys(CASE_TAG_KINDS).sort()).toEqual(Object.keys(CASE_TAGS).sort());
    expect(CHARGES).toContain("bribery");
    expect(CHARGES).not.toContain("land"); // a sector
  });

  it("districts are the 77, in the API's spelling, with Nepali names", () => {
    expect(Object.keys(DISTRICTS)).toHaveLength(77);
    expect(DISTRICTS.Kavrepalanchowk).toEqual({ en: "Kavrepalanchowk", ne: "काभ्रेपलान्चोक" });
    expect(DISTRICTS.Nawalpur.ne).toBe("नवलपुर");
  });

  it("maps each hub to its search filter", () => {
    expect(hubFilter({ kind: "office", id: "land-revenue" })).toEqual({ office_type: ["land_revenue"] });
    expect(hubFilter({ kind: "charge", id: "bribery" })).toEqual({ tags: ["bribery"] });
    expect(hubFilter({ kind: "district", id: "kavrepalanchowk" })).toEqual({ district: ["Kavrepalanchowk"] });
  });

  it("labels hubs in both languages", () => {
    expect(hubLabel({ kind: "office", id: "survey" }, "ne")).toBe("नापी कार्यालय");
    expect(hubLabel({ kind: "charge", id: "bribery" }, "ne")).toBe("घुस रिसवत");
    expect(hubLabel({ kind: "district", id: "kathmandu" }, "en")).toBe("Kathmandu");
  });
});

describe("listedHubs", () => {
  it("keeps offices, charges and districts with at least 3 cases, biggest first", () => {
    const hubs = listedHubs(
      {
        tags: [
          { name: "forged-documents", count: 863 },
          { name: "bribery", count: 966 },
          { name: "education", count: 58 }, // a sector: never a charge hub
          { name: "witness-tampering", count: 1 }, // too few
        ],
        district: [
          { name: "Lalitpur", count: 142 },
          { name: "Kathmandu", count: 677 },
          { name: "Mustang", count: 2 },
        ],
      },
      { survey: 112, "land-revenue": 191, customs: 0 },
    );
    expect(hubs.map((h) => `${h.kind}/${h.id}`)).toEqual([
      "office/land-revenue",
      "office/survey",
      "charge/bribery",
      "charge/forged-documents",
      "district/kathmandu",
      "district/lalitpur",
    ]);
  });
});

describe("hubIntroFacts", () => {
  const hit = (date: string | null) => ({ card: { proceedings_started_on: date } });

  it("takes the count, the court-date range and the top three of the other axes", () => {
    const facts = hubIntroFacts(
      { kind: "office" },
      {
        count: 112,
        // Newest-first, but an undated case (sorted by creation date) can lead.
        results: [hit(null), hit("2026-11-30"), hit("2025-01-02")],
        facets: {
          district: [
            { name: "Bara", count: 5 },
            { name: "Kathmandu", count: 30 },
            { name: "Rupandehi", count: 9 },
            { name: "Parsa", count: 7 },
          ],
          tags: [
            { name: "bribery", count: 80 },
            { name: "land-administration", count: 40 }, // a sector, not a charge
            { name: "forged-documents", count: 3 },
          ],
        },
      },
      { results: [hit("2012-07-17")] },
    );
    expect(facts).toEqual({
      count: 112,
      first: "2012-07-17",
      last: "2026-11-30",
      topDistricts: [
        { name: "Kathmandu", count: 30 },
        { name: "Rupandehi", count: 9 },
        { name: "Parsa", count: 7 },
      ],
      topCharges: [
        { name: "bribery", count: 80 },
        { name: "forged-documents", count: 3 },
      ],
    });
  });

  it("does not list its own axis, and states no range without dates", () => {
    const facts = hubIntroFacts(
      { kind: "district" },
      { count: 4, results: [hit(null)], facets: { district: [{ name: "Bara", count: 4 }] } },
      { results: [hit(null)] },
    );
    expect(facts.topDistricts).toEqual([]);
    expect(facts.first).toBeNull();
    expect(facts.last).toBeNull();
  });
});

describe("scopeApplied", () => {
  it("trusts an office count only when the hits carry the office type", () => {
    const office = { kind: "office", id: "survey" } as const;
    expect(scopeApplied(office, { count: 3, results: [{ extra: { office_type: ["survey"] } }] })).toBe(true);
    // An API older than the scope ignores it and returns every case.
    expect(scopeApplied(office, { count: 3138, results: [{ extra: {} }] })).toBe(false);
    expect(scopeApplied(office, { count: 0, results: [] })).toBe(true);
    expect(scopeApplied({ kind: "charge", id: "bribery" }, { count: 9, results: [{}] })).toBe(true);
  });
});

describe("browse strings", () => {
  const keys = (obj: object, prefix = ""): string[] =>
    Object.entries(obj).flatMap(([k, v]) =>
      v && typeof v === "object" ? keys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`],
    );

  it("has the same keys in Nepali and English", () => {
    expect(keys(BROWSE_STRINGS.ne).sort()).toEqual(keys(BROWSE_STRINGS.en).sort());
  });
});
