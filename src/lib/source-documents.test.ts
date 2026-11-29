import { describe, expect, it } from "vitest";

import { accessCounts, formatAsOf, parseSourceDocStats, sharePct } from "@/lib/source-documents";
import { block, stats } from "@/lib/source-documents.fixtures";

describe("parseSourceDocStats", () => {
  it("accepts the contract payload as is", () => {
    const payload = stats();
    expect(parseSourceDocStats(payload)).toBe(payload);
  });

  it("accepts the full API payload, extra pipeline keys included", () => {
    const payload = {
      ...stats(),
      scopes: {
        published_cases: { ...block(), withheld_reasons: { awaiting_redaction: 8 }, text: { with_text: 1 } },
        archive: stats().scopes.archive,
      },
    };
    expect(parseSourceDocStats(payload)).toBe(payload);
  });

  it.each([
    ["null", null],
    ["a 404 body", { detail: "Not found." }],
    ["no as_of", { ...stats(), as_of: undefined }],
    ["a missing scope", { as_of: "2026-11-27T00:00:00Z", scopes: { archive: block() } }],
    ["a negative count", { ...stats(), scopes: { ...stats().scopes, archive: block({ total: -1 }) } }],
    [
      "a missing pdf state",
      { ...stats(), scopes: { ...stats().scopes, archive: { ...block(), pdf: { redacted: 1 } } } },
    ],
    [
      "states that don't add up to the total",
      { ...stats(), scopes: { ...stats().scopes, archive: block({ total: 5682 }) } },
    ],
    ["a bad cases count", { ...stats(), scopes: { ...stats().scopes, archive: block({ cases: -2 }) } }],
  ])("rejects %s, so the section hides instead of drawing wrong figures", (_label, value) => {
    expect(parseSourceDocStats(value)).toBeNull();
  });
});

describe("accessCounts", () => {
  it("splits the archive the way a reader sees it, and every level adds up", () => {
    const a = accessCounts(stats().scopes.archive);
    expect(a).toEqual({
      total: 378900,
      noFile: 218504,
      withFile: 160396,
      isPublic: 28274,
      isPrivate: 132122,
      redacted: 24198,
      publisherLink: 4075,
      notYetRedacted: 1,
    });
    expect(a.withFile + a.noFile).toBe(a.total);
    expect(a.isPublic + a.isPrivate).toBe(a.withFile);
    expect(a.redacted + a.publisherLink + a.notYetRedacted).toBe(a.isPublic);
  });

  it("does the same for published-case sources", () => {
    const a = accessCounts(block());
    expect([a.total, a.withFile, a.isPublic, a.isPrivate]).toEqual([5681, 5678, 5548, 130]);
  });
});

describe("sharePct", () => {
  it("rounds down to one decimal so a gap never rounds away", () => {
    expect(sharePct(5548, 5678)).toBe(97.7); // 97.71…
    expect(sharePct(99_999, 100_000)).toBe(99.9);
    expect(sharePct(1, 3)).toBe(33.3);
  });

  it("is 0 for an empty whole", () => {
    expect(sharePct(5, 0)).toBe(0);
  });
});

describe("formatAsOf", () => {
  it("writes the Nepal-time day in Bikram Sambat for Nepali readers", () => {
    // 20:30 UTC on 27 Nov is already 28 Nov (02:15) in Kathmandu = 2083 Mangsir 12.
    expect(formatAsOf("2026-11-27T20:30:00Z", "ne")).toBe("२०८३ मंसिर १२");
  });

  it("writes a plain date for English readers", () => {
    expect(formatAsOf("2026-11-27T12:48:20+00:00", "en")).toBe("27 November 2026");
  });

  it("is null for an unreadable timestamp", () => {
    expect(formatAsOf("not a date", "en")).toBeNull();
  });
});
