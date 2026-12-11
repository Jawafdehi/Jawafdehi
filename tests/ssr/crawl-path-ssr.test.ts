// SPDX-License-Identifier: Hippocratic-3.0
// @vitest-environment node
//
// node, not jsdom: the edge renders with no DOM (see case-page-ssr.test.ts).
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ArchiveSearchResponse } from "@/types/search";

/**
 * The crawl path (SEO action 1, 11 Dec 2026): every published case within a
 * few plain-link clicks of the home page. These render the real pages through
 * the real entry-server and assert the links are in the HTML, not added after
 * hydration, and that each prefetch fills exactly the key its page reads (a
 * hand-copied key is how #440/#465 served /cases as a skeleton).
 */

const { getCases, getCaseById, getCasesCitingEntity, searchArchive, httpGet } = vi.hoisted(() => ({
  getCases: vi.fn(),
  getCaseById: vi.fn(),
  getCasesCitingEntity: vi.fn(),
  searchArchive: vi.fn(),
  httpGet: vi.fn(),
}));

vi.mock("@/services/jds-api", () => ({
  getCases,
  getCaseById,
  getCasesCitingEntity,
  getCasesCitingCourtCase: vi.fn(),
  getStatistics: vi.fn(async () => ({})),
}));
vi.mock("@/services/search-api", () => ({ searchArchive }));
vi.mock("@/services/http", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/services/http")>();
  real.http.get = httpGet as unknown as typeof real.http.get;
  return real;
});

const { render } = await import("../../src/entry-server");
const { initialNewCasesQueries } = await import("@/queries/new-cases");
const { caseRelatedCasesQuery, entityRelatedCasesQuery } = await import("@/queries/related-cases");
const { nepalToday } = await import("@/lib/new-cases");

const keysOf = (dehydratedState: unknown) =>
  (dehydratedState as { queries: { queryKey: unknown }[] }).queries.map((q) => q.queryKey);

// Fictional cases, per the repo's fixture rule.
const row = (id: number, slug: string, date: string) => ({
  id,
  slug,
  title: `${slug} मुद्दा`,
  case_type: "CORRUPTION",
  offence_type: "CORRUPTION",
  state: "PUBLISHED",
  case_publish_date: date,
  tags: ["bribery"],
  entities: [],
  court_cases: [],
  created_at: `${date}T00:00:00Z`,
});

afterEach(() => vi.clearAllMocks());

describe("/new-cases/ at the edge", () => {
  it("renders this week's cases as links, from the keys the page reads", async () => {
    const today = nepalToday();
    getCases.mockImplementation(async (params: { published_after?: string; page_size?: number }) =>
      params.page_size === 1
        ? { count: 1, next: null, previous: null, results: [row(1, "purano-mudda", "2020-01-01")] }
        : {
            count: 1,
            next: null,
            previous: null,
            results: [row(7, `namuna-ghus-${params.published_after}`, params.published_after ?? today)],
          },
    );

    const { html, dehydratedState, prefetch } = await render("/new-cases/", undefined, { edge: true });

    expect(prefetch.failed).toEqual([]);
    const initial = initialNewCasesQueries(today);
    for (const query of initial.weeks) expect(keysOf(dehydratedState)).toContainEqual([...query.queryKey]);
    // Every week shown has its case linked: a real <a href="/case/…/">.
    expect(html.match(/href="\/case\/namuna-ghus-[^"]+\/"/g)?.length).toBeGreaterThanOrEqual(8);
    expect(html).not.toContain('aria-label="नयाँ मुद्दाहरू लोड हुँदैछन्"');
  });

  it("reports a failed week, so the edge keeps its last good copy", async () => {
    getCases.mockRejectedValue(Object.assign(new Error("timeout of 7000ms exceeded"), { code: "ECONNABORTED" }));
    const { prefetch } = await render("/new-cases/", undefined, { edge: true });
    expect(prefetch.failed.length).toBeGreaterThan(0);
  });
});

describe("a case page's related cases", () => {
  const SLUG = "kailali-vidyalaya-ghus-083-cr-0082";
  const kase = {
    ...row(42, SLUG, "2026-12-11"),
    tags: ["bribery", "kailali"],
    entities: [
      {
        nes_id: "https://jawafdehi.org/entity/location/district/kailali-np0771",
        display_name: "Kailali",
        entity_type: "AdministrativeArea,jawafdehi:District",
        type: "location",
      },
    ],
    description: "",
    key_allegations: [],
    timeline: [],
    evidence: [],
    authors: [],
    dates: { stages: [] },
    versionInfo: {},
  };

  function searchHit(slug: string) {
    return {
      type: "case",
      id: `https://jawafdehi.org/case/${slug}`,
      source_app: "jawafdehi",
      title: { ne: `${slug} शीर्षक`, en: null },
      snippet: { ne: null, en: null },
      url: `/case/${slug}`,
      api_url: null,
      matched_fields: [],
      score: 1,
      extra: {},
      card: { slug },
    };
  }

  it("renders up to ten links to cases sharing its charge, district or type", async () => {
    getCaseById.mockResolvedValue(kase);
    searchArchive.mockImplementation(async (params: Record<string, unknown>) => ({
      count: 100,
      page: params.page ?? 1,
      page_size: params.page_size,
      facets: {
        tags: [{ name: "bribery", count: 966 }],
        district: [{ name: "Kailali", count: 95 }],
        case_type: [{ name: "CORRUPTION", count: 2965 }],
      },
      results: params.page_size === 1 ? [] : [0, 1, 2, 3].map((i) => searchHit(`${Object.values(params).join("-")}-${i}`)),
    }) as unknown as ArchiveSearchResponse);

    const { html, dehydratedState, prefetch } = await render(`/case/${SLUG}/`, undefined, { edge: true });

    expect(prefetch.failed).toEqual([]);
    expect(keysOf(dehydratedState)).toContainEqual([...caseRelatedCasesQuery(kase).queryKey]);
    const section = html.slice(html.indexOf('id="case-related-cases-heading"'));
    expect(section.match(/href="\/case\/[^"]+\/"/g)?.length).toBe(10);
    // Filtered by the charge, the district and the offence type.
    const filters = searchArchive.mock.calls.map((c) => c[0]).filter((p) => p.page_size !== 1);
    expect(filters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tags: ["bribery"] }),
        expect.objectContaining({ district: ["Kailali"] }),
        expect.objectContaining({ case_type: ["CORRUPTION"] }),
      ]),
    );
  });

  it("still renders the case when the related search fails", async () => {
    getCaseById.mockResolvedValue({ ...kase, slug: `${SLUG}-b` });
    searchArchive.mockRejectedValue(new Error("timeout"));
    const { html, prefetch } = await render(`/case/${SLUG}-b/`, undefined, { edge: true });
    expect(prefetch.failed).toEqual([]);
    expect(html).not.toContain('id="case-related-cases-heading"');
  });
});

describe("entity case-list pages", () => {
  const ENTITY = "https://jawafdehi.org/entity/location/district/kathmandu-np0327";
  const tail = "location/district/kathmandu-np0327";

  it("renders page N of a big list, linked to its neighbours with plain hrefs", async () => {
    httpGet.mockResolvedValue({ data: { "@id": ENTITY, "@type": ["AdministrativeArea"], name: { en: "Kathmandu", ne: "काठमाडौं" } } });
    getCasesCitingEntity.mockImplementation(async (_iri: string, params: { page?: number }) => ({
      count: 674,
      next: "x",
      previous: null,
      results: [row(100 + (params.page ?? 1), `kathmandu-page-${params.page ?? 1}`, "2026-10-03")],
    }));

    const { html, dehydratedState, prefetch, helmetContext } = await render(`/entity/${tail}/?page=3`, undefined, { edge: true });

    expect(prefetch.failed).toEqual([]);
    expect(getCasesCitingEntity).toHaveBeenCalledWith(ENTITY, { page_size: 50, page: 3 });
    expect(keysOf(dehydratedState)).toContainEqual([...entityRelatedCasesQuery(ENTITY, 3).queryKey]);
    expect(html).toContain('href="/case/kathmandu-page-3/"');
    expect(html).toContain(`href="/entity/${tail}/?page=2"`);
    expect(html).toContain(`href="/entity/${tail}/?page=4"`);
    expect(html).toContain(`href="/entity/${tail}/"`);
    // Self-canonical per page, as Google's pagination guidance asks.
    expect(helmetContext.helmet?.link.toString()).toContain(`https://jawafdehi.org/entity/${tail}/?page=3`);
  });
});

describe("the home page", () => {
  it("links /new-cases/ and the district pages", async () => {
    searchArchive.mockResolvedValue({ count: 0, results: [], facets: {} } as unknown as ArchiveSearchResponse);
    const { html } = await render("/", undefined, { edge: true });
    expect(html).toContain('href="/new-cases/"');
    expect(html).toContain('href="/entity/location/district/jhapa-np0104/"');
    expect(html.match(/href="\/entity\/location\/district\/[^"]+\/"/g)?.length).toBeGreaterThanOrEqual(76);
  });
});
