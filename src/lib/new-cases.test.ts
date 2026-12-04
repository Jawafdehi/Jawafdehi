import { describe, expect, it } from "vitest";

import {
  addDays,
  casesInWeek,
  caseTitleFor,
  courtChip,
  cutoffFor,
  feedUrls,
  formatCount,
  formatRowDate,
  formatWeekAD,
  formatWeekBS,
  hasCaseBefore,
  nepalToday,
  nextPageNumber,
  planWeeks,
  publishDate,
  recentWeeks,
  uniqueById,
  weekStartOf,
  weeksAgo,
  weeksToFetch,
} from "@/lib/new-cases";
import type { Case, PaginatedCaseList } from "@/types/jds";

const item = (id: number, case_publish_date: string | null, extra: Partial<Case> = {}) =>
  ({ id, case_publish_date, title: `मुद्दा ${id}`, ...extra }) as Case;

describe("dates", () => {
  it("reads the date part of a publish date and rejects junk", () => {
    expect(publishDate("2026-11-24")).toBe("2026-11-24");
    expect(publishDate("2026-11-24T10:00:00Z")).toBe("2026-11-24");
    expect(publishDate(null)).toBeNull();
    expect(publishDate("")).toBeNull();
    expect(publishDate("2026-02-31")).toBeNull();
    expect(publishDate("२०८३-०८-०८")).toBeNull();
  });

  it("adds days across month and year ends", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });

  it("takes today's date in Nepal, not in UTC", () => {
    // 20:00 UTC on Thursday is already 01:45 on Friday in Kathmandu.
    expect(nepalToday(new Date("2026-11-26T20:00:00Z"))).toBe("2026-11-27");
    expect(nepalToday(new Date("2026-11-26T18:14:00Z"))).toBe("2026-11-26");
    expect(nepalToday(new Date("2026-11-26T18:15:00Z"))).toBe("2026-11-27");
  });
});

describe("digest weeks run Friday to Thursday", () => {
  it.each([
    ["2026-11-20", "2026-11-20"], // Friday starts a week
    ["2026-11-24", "2026-11-20"], // Tuesday
    ["2026-11-26", "2026-11-20"], // Thursday, digest day, ends it
    ["2026-11-27", "2026-11-27"], // next Friday
    ["2027-01-01", "2027-01-01"], // a Friday across the year end
    ["2026-12-31", "2026-12-25"],
  ])("%s falls in the week starting %s", (day, start) => {
    expect(weekStartOf(day)).toBe(start);
  });

  it("lists the recent weeks newest first, the current one included", () => {
    expect(recentWeeks("2026-11-26", 3)).toEqual([
      { start: "2026-11-20", end: "2026-11-26" },
      { start: "2026-11-13", end: "2026-11-19" },
      { start: "2026-11-06", end: "2026-11-12" },
    ]);
    expect(recentWeeks("2026-11-26", 0)).toEqual([]);
  });

  it("cuts off at the oldest week's Friday", () => {
    expect(cutoffFor("2026-11-26", 1)).toBe("2026-11-20");
    expect(cutoffFor("2026-11-26", 8)).toBe("2026-10-02");
  });
});

describe("casesInWeek / uniqueById", () => {
  it("keeps only the cases dated inside the week, both ends included", () => {
    const week = { start: "2026-11-20", end: "2026-11-26" };
    const cases = [item(1, "2026-11-20"), item(2, "2026-11-26"), item(3, "2026-11-19"), item(4, null), item(5, "2026-11-27")];
    expect(casesInWeek(cases, week).map((c) => c.id)).toEqual([1, 2]);
  });

  it("drops a row a page boundary repeated, keeping the first", () => {
    expect(uniqueById([item(1, "2026-11-24"), item(2, "2026-11-24"), item(1, "2026-11-24")]).map((c) => c.id)).toEqual([
      1, 2,
    ]);
  });
});

describe("planWeeks: an empty current week is hidden", () => {
  // Thursday 26 Nov 2026: the current week is 20–26 Nov.
  const today = "2026-11-26";
  const fetched = recentWeeks(today, weeksToFetch(3));
  const starts = (weeks: { start: string }[]) => weeks.map((w) => w.start);

  it("fetches one spare week", () => {
    expect(weeksToFetch(8)).toBe(9);
    expect(weeksToFetch(0)).toBe(2);
  });

  it("hides the current week when it has no cases and opens on last week", () => {
    const plan = planWeeks(fetched, 0, 3);
    expect(starts(plan.shown)).toEqual(["2026-11-13", "2026-11-06", "2026-10-30"]);
    // The spare week is on screen, so there is none left over.
    expect(plan.spare).toBeNull();
  });

  it("shows the current week when it has cases, leaving the spare week over", () => {
    const plan = planWeeks(fetched, 4, 3);
    expect(starts(plan.shown)).toEqual(["2026-11-20", "2026-11-13", "2026-11-06"]);
    expect(plan.spare).toEqual({ start: "2026-10-30", end: "2026-11-05" });
  });

  it("names a week by how long ago it was, not by its place on the page", () => {
    expect(weeksAgo("2026-11-20", today)).toBe(0);
    expect(weeksAgo("2026-11-13", today)).toBe(1);
    expect(weeksAgo("2026-10-30", today)).toBe(3);
  });
});

describe("paging helpers", () => {
  const page = (results: Case[], next: number | null): PaginatedCaseList => ({
    count: 0,
    previous: null,
    next: next ? `https://api.jawafdehi.org/api/cases/?page=${next}&page_size=100` : null,
    results,
  });

  it("reads a probe response by publish date, not by its presence", () => {
    expect(hasCaseBefore(page([item(1, "2026-11-19")], null), "2026-11-20")).toBe(true);
    // An API that ignored published_before hands back a current case.
    expect(hasCaseBefore(page([item(1, "2026-11-24")], null), "2026-11-20")).toBe(false);
    expect(hasCaseBefore(page([item(1, null)], null), "2026-11-20")).toBe(false);
    expect(hasCaseBefore(page([], null), "2026-11-20")).toBe(false);
  });

  it("reads the page number out of a next link", () => {
    expect(nextPageNumber("https://api.jawafdehi.org/api/cases/?ordering=x&page=7")).toBe(7);
    expect(nextPageNumber("/api/cases/?page=2")).toBe(2);
    expect(nextPageNumber(null)).toBeNull();
    expect(nextPageNumber("https://api.jawafdehi.org/api/cases/")).toBeNull();
  });
});

describe("labels", () => {
  it("names a week in BS with Nepali numerals", () => {
    // 2026-11-20 is 2083 Mangsir 4; 2026-11-26 is Mangsir 10.
    expect(formatWeekBS({ start: "2026-11-20", end: "2026-11-26" })).toBe("२०८३ मंसिर ४–१०");
    // Across a month boundary.
    expect(formatWeekBS({ start: "2026-11-13", end: "2026-11-19" })).toMatch(/^२०८३ कार्तिक २७ – मंसिर ३$/);
  });

  it("names a week in AD", () => {
    expect(formatWeekAD({ start: "2026-11-20", end: "2026-11-26" })).toBe("20–26 Nov 2026");
    expect(formatWeekAD({ start: "2026-11-27", end: "2026-12-03" })).toBe("27 Nov – 3 Dec 2026");
    expect(formatWeekAD({ start: "2026-12-25", end: "2026-12-31" })).toBe("25–31 Dec 2026");
    expect(formatWeekAD({ start: "2027-12-31", end: "2028-01-06" })).toBe("31 Dec 2027 – 6 Jan 2028");
  });

  it("dates a row in the reader's calendar", () => {
    expect(formatRowDate("2026-11-24", "ne")).toBe("मंसिर ८");
    expect(formatRowDate("2026-11-24", "en")).toBe("24 Nov");
  });

  it("counts in the reader's numerals", () => {
    expect(formatCount(71, "ne")).toBe("७१");
    expect(formatCount(71, "en")).toBe("71");
  });

  it("uses the English title in English, falling back to the Nepali one", () => {
    expect(caseTitleFor({ title: "नेपाली", title_en: "English" }, "en")).toBe("English");
    expect(caseTitleFor({ title: "नेपाली", title_en: "  " }, "en")).toBe("नेपाली");
    expect(caseTitleFor({ title: "नेपाली", title_en: null }, "en")).toBe("नेपाली");
    expect(caseTitleFor({ title: "नेपाली", title_en: "English" }, "ne")).toBe("नेपाली");
  });

  it("turns a court-case IRI into a linked chip with the court's name", () => {
    expect(courtChip("https://jawafdehi.org/courtcase/special/083-cr-0063", "ne")).toEqual({
      key: "special/083-cr-0063",
      href: "/courtcase/special/083-cr-0063",
      label: "083-CR-0063 · विशेष अदालत",
    });
    expect(courtChip("https://jawafdehi.org/courtcase/kathmandudc/081-c1-0001", "en")?.label).toBe(
      "081-C1-0001 · District Court Kathmandu",
    );
    expect(courtChip("special:083-CR-0063", "en")).toBeNull();
  });
});

describe("feedUrls", () => {
  it("asks for English titles on the English page", () => {
    expect(feedUrls("ne")).toEqual({
      rss: "https://api.jawafdehi.org/api/feeds/new-cases.rss",
      atom: "https://api.jawafdehi.org/api/feeds/new-cases.atom",
    });
    expect(feedUrls("en").rss).toBe("https://api.jawafdehi.org/api/feeds/new-cases.rss?lang=en");
  });
});
