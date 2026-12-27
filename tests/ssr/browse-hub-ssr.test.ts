// SPDX-License-Identifier: Hippocratic-3.0
// @vitest-environment node
//
// node, not jsdom: react-helmet-async only fills helmetContext when there is no
// DOM, and the head is what half of this checks. See case-page-ssr.test.ts.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ArchiveSearchParams, ArchiveSearchResponse } from "@/types/search";

/**
 * A case hub (/browse/<kind>/<id>/) rendered at the edge must carry, in the
 * server HTML: a plain link to every case on the page, ?page= links to the
 * rest, a self canonical, and an intro whose numbers come from the API.
 */

const { searchArchive } = vi.hoisted(() => ({ searchArchive: vi.fn() }));
vi.mock("@/services/search-api", () => ({ searchArchive }));
// /browse is lazy; React's browser server build gives the Worker's own
// renderToReadableStream path under Node (see courtcase-page-ssr.test.ts).
vi.mock("react-dom/server", async () => vi.importActual("react-dom/server.browser"));

// Fictional cases, per the repo's fixture rule.
function hit(slug: string, date: string | null) {
  return {
    type: "case",
    id: `https://jawafdehi.org/case/${slug}`,
    source_app: "jawafdehi",
    title: { ne: `नमुना मुद्दा ${slug}`, en: null },
    snippet: {},
    url: `/case/${slug}`,
    api_url: `/api/cases/${slug}/`,
    matched_fields: [],
    score: 1,
    extra: { office_type: ["survey"], proceedings_started_on: date },
    card: {
      slug,
      title: `नमुना मुद्दा ${slug}`,
      short_description: null,
      tags: ["bribery"],
      entities: [],
      stages: [],
      timeline: [],
      key_allegations: [],
      bigo: null,
      proceedings_started_on: date,
    },
  };
}

const COUNT = 60;
const facets = {
  entity_type: [], case_type: [], status: [], court: [], court_type: [], province: [], material_type: [],
  tags: [{ name: "bribery", count: 41 }, { name: "forged-documents", count: 2 }, { name: "land-administration", count: 30 }],
  district: [{ name: "Kathmandu", count: 22 }, { name: "Rupandehi", count: 9 }, { name: "Bara", count: 4 }, { name: "Parsa", count: 2 }],
};

function respond(params: ArchiveSearchParams): ArchiveSearchResponse {
  const page = params.page ?? 1;
  const size = params.page_size ?? 10;
  const slugs = Array.from({ length: Math.max(0, Math.min(size, COUNT - (page - 1) * size)) }, (_, i) =>
    `ram-survey-case-${(page - 1) * size + i + 1}`,
  );
  const date = params.sort === "oldest" ? "2012-07-17" : "2026-11-30";
  return {
    query: "", lang: "both", sort: params.sort ?? "newest", page, page_size: size, count: COUNT,
    counts: { case: COUNT }, facets: params.include_facets === false ? {} : facets,
    results: slugs.map((s) => hit(s, date)), next_cursor: null, did_you_mean: null,
  } as unknown as ArchiveSearchResponse;
}

const { render } = await import("../../src/entry-server");
const { hubPageQuery } = await import("@/queries/browse");
const renderHub = (path: string) => render(path, undefined, { edge: true });

describe("SSR of a case hub", () => {
  beforeEach(() => {
    searchArchive.mockReset();
    searchArchive.mockImplementation(async (params: ArchiveSearchParams) => respond(params));
  });

  it("asks the API for the hub's own filter", async () => {
    await renderHub("/browse/office/survey/");
    for (const [params] of searchArchive.mock.calls) {
      expect(params).toMatchObject({ type: "case", office_type: ["survey"] });
    }
  });

  it("links every case on the page and the next page, with plain hrefs", async () => {
    const { html, prefetch } = await renderHub("/browse/office/survey/");
    expect(prefetch.failed).toEqual([]);
    expect(html).not.toContain('aria-busy="true"');
    for (let i = 1; i <= 50; i++) expect(html).toContain(`href="/case/ram-survey-case-${i}/"`);
    expect(html).toContain('href="/browse/office/survey/?page=2"');
  });

  it.each([
    ["/browse/office/survey/", 2],
    ["/browse/office/survey/?page=2", 3],
    ["/browse/district/", 1],
    ["/browse/", 6],
  ])("renders %s from %i searches", async (path, searches) => {
    await renderHub(path);
    expect(searchArchive).toHaveBeenCalledTimes(searches);
  });

  it("does not repeat the summary searches for page 2 in a tab that has page 1", async () => {
    const client = new QueryClient();
    const hub = { kind: "office", id: "survey", page: 1 } as const;
    await client.fetchQuery(hubPageQuery(hub, client));
    searchArchive.mockClear();
    await client.fetchQuery(hubPageQuery({ ...hub, page: 2 }, client));
    expect(searchArchive).toHaveBeenCalledTimes(1);
  });

  it("states the count, the BS date range and the top districts and charges from the data", async () => {
    const { html } = await renderHub("/browse/office/survey/");
    expect(html).toContain("नापी कार्यालयसँग जोडिएका ६० मुद्दा प्रकाशित छन्।");
    // 2012-07-17 is 2069 Shrawan 2 BS; 2026-11-30 is 2083 Mangsir 14 BS.
    expect(html).toMatch(/यी मुद्दा २०६९ श्रावण २ देखि २०८३ मंसिर १४ सम्म अदालतमा दर्ता भएका हुन्।/);
    // Top districts link to their own hubs, biggest first; a sector tag is not a charge.
    expect(html).toContain('href="/browse/district/kathmandu/"');
    expect(html).toContain('href="/browse/charge/bribery/"');
    expect(html).not.toContain("/browse/charge/land-administration/");
    // Below the floor here means no hub to link to: shown, not linked.
    expect(html).toContain("कीर्ते कागजात · २");
    expect(html).not.toContain('href="/browse/charge/forged-documents/"');
    // The site's caveat, as on a case page.
    expect(html).toContain("हामी न्यायिक निकाय होइनौं");
  });

  it("is self-canonical, page by page", async () => {
    const first = (await renderHub("/browse/office/survey/")).helmetContext.helmet;
    expect(first?.link?.toString()).toContain('rel="canonical" href="https://jawafdehi.org/browse/office/survey/"');
    expect(first?.title?.toString()).toMatch(/>नापी कार्यालयसँग जोडिएका मुद्दा \| /);
    const second = await renderHub("/browse/office/survey/?page=2");
    expect(second.helmetContext.helmet?.link?.toString()).toContain(
      'href="https://jawafdehi.org/browse/office/survey/?page=2"',
    );
    expect(second.html).toContain('href="/case/ram-survey-case-60/"');
    expect(second.html).toContain('href="/browse/office/survey/"');
  });

  it("is a 404 when the API has too few cases, or ignored the office scope", async () => {
    searchArchive.mockImplementation(async (params: ArchiveSearchParams) => ({ ...respond(params), count: 2 }));
    expect((await renderHub("/browse/charge/witness-tampering/")).prefetch.failed).toContainEqual(
      expect.objectContaining({ status: 404 }),
    );
    searchArchive.mockImplementation(async (params: ArchiveSearchParams) => {
      const r = respond(params);
      return { ...r, results: r.results.map((x) => ({ ...x, extra: {} as ArchiveSearchResponse["results"][number]["extra"] })) };
    });
    expect((await renderHub("/browse/office/survey/")).prefetch.failed).toContainEqual(
      expect.objectContaining({ status: 404 }),
    );
  });

  it("renders the index with a link to every listed hub", async () => {
    const { html, prefetch, helmetContext } = await renderHub("/browse/");
    expect(prefetch.failed).toEqual([]);
    expect(html).toContain('href="/browse/office/survey/"');
    // Every fixture hit carries office_type ["survey"], so the API "ignored" the
    // other offices' scope: they are left out rather than shown with 60 cases.
    expect(html).not.toContain('href="/browse/office/land-revenue/"');
    expect(html).toContain('href="/browse/charge/bribery/"');
    // The district lists moved to the map page; the index links to the map.
    expect(html).toContain('href="/browse/district/"');
    expect(html).not.toContain('href="/browse/district/kathmandu/"');
    expect(helmetContext.helmet?.link?.toString()).toContain('href="https://jawafdehi.org/browse/"');
  });

  it("renders the district map with a link to every district hub, from the index's query", async () => {
    const { html, prefetch, helmetContext } = await renderHub("/browse/district/?d=kathmandu");
    expect(prefetch.failed).toEqual([]);
    expect(html).toContain('href="/browse/district/kathmandu/"');
    expect(html).toContain('href="/browse/district/rupandehi/"');
    expect(html).not.toContain('href="/browse/district/parsa/"'); // 2 cases: below the floor
    // ?d= opens the panel only after hydration, so the edge copy is one page.
    expect(html).not.toContain('aria-current="true"');
    expect(helmetContext.helmet?.link?.toString()).toContain('href="https://jawafdehi.org/browse/district/"');
    expect(helmetContext.helmet?.meta?.toString()).toContain("/assets/og/district-map.jpg");
  });
});
