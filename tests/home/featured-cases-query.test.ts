import { describe, expect, it, vi, beforeEach } from "vitest";

const { searchArchiveMock } = vi.hoisted(() => ({ searchArchiveMock: vi.fn() }));

vi.mock("@/services/search-api", () => ({ searchArchive: searchArchiveMock }));

const { FEATURED_CASE_COUNT, FEATURED_CASE_GRID_COUNT, featuredCasesQuery } =
  await import("@/queries/home");

describe("featuredCasesQuery", () => {
  beforeEach(() => {
    searchArchiveMock.mockReset();
    searchArchiveMock.mockResolvedValue({ results: [] });
  });

  it("asks the search API for the editorial-weight order", async () => {
    // `sort` is a server-side ChoiceField, so this string is a contract with the
    // API's ALL_SORTS, not a local preference: the home page is the curated
    // shelf ("featured" = weight, then newest), as is the /search/?type=case
    // browse the homepage's case count links to. A typo is a 400 that leaves the section
    // on its skeleton.
    await featuredCasesQuery().queryFn();

    expect(searchArchiveMock).toHaveBeenCalledWith({
      type: "case",
      sort: "featured",
      page_size: FEATURED_CASE_COUNT,
      // A case series fills one grid cell in place of its member cases.
      collapse_series: true,
    });
  });

  it("fetches one more case than the grid shows, for the spotlight lead", () => {
    // The section renders results[0] as the navy spotlight and the REST as the
    // grid, so fetching exactly the grid size leaves the grid one card short —
    // which is how it silently showed 5 tiles for a 6-card constant.
    expect(FEATURED_CASE_GRID_COUNT).toBe(6);
    expect(FEATURED_CASE_COUNT).toBe(FEATURED_CASE_GRID_COUNT);
  });

  it("keeps the cache key stable across calls", () => {
    // The SSR prefetch and the client render both key off this. A key that varies
    // per call (a fresh object identity is fine, differing contents are not) means
    // SSR fills an entry the client never reads and the grid flashes its skeleton.
    expect(featuredCasesQuery().queryKey).toEqual(featuredCasesQuery().queryKey);
    expect(featuredCasesQuery().queryKey).toEqual([
      "home-featured-cases",
      { page_size: FEATURED_CASE_COUNT, collapse_series: true },
    ]);
  });
});
