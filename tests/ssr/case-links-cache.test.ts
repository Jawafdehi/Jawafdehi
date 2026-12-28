// SPDX-License-Identifier: Hippocratic-3.0
import { afterEach, describe, expect, it, vi } from 'vitest';

import worker, { EdgePages } from '../../worker';
import { courtCaseTails, pageTag, pageTags } from '../../worker/edge-cache';
import { relatedBlock, searchInBlocks, type CaseLinksParams } from '../../src/lib/case-related';
import { caseRelatedCasesQuery, searchCaseLinks } from '../../src/queries/related-cases';
import { bundle } from '../support/edge-bundle-stub';

// The "related cases" searches shared between case pages at the edge: the same
// links as before, one cached search for many pages, and no hidden case left in it.

const { searchArchive } = vi.hoisted(() => ({ searchArchive: vi.fn() }));
vi.mock('@/services/search-api', () => ({ searchArchive }));

const TOTAL = 131;
const search = async (p: CaseLinksParams) => {
  const from = ((p.page ?? 1) - 1) * p.page_size;
  const group = p.tags?.[0] ?? p.district?.[0] ?? p.case_type?.[0];
  return {
    facets: {
      tags: [{ name: 'bribery', count: TOTAL }],
      district: [{ name: 'Kailali', count: TOTAL }],
      case_type: [{ name: 'CORRUPTION', count: TOTAL }],
    },
    results: Array.from({ length: Math.max(0, Math.min(p.page_size, TOTAL - from)) }, (_, i) => ({
      type: 'case',
      url: `/case/${group}-${from + i}`,
      title: { ne: `मुद्दा ${from + i}`, en: null },
      card: null,
    })),
  };
};
const item = (n: number) => ({
  slug: `ram-case-${n}`,
  tags: ['bribery'],
  case_type: 'CORRUPTION',
  entities: [{ nes_id: 'https://jawafdehi.org/entity/location/district/kailali', display_name: 'Kailali' }],
}) as unknown as Parameters<typeof caseRelatedCasesQuery>[0];

const newEdgePages = (ctx: unknown) =>
  new (EdgePages as unknown as new (ctx: unknown, env: unknown) => EdgePages)(ctx, {});

afterEach(() => {
  vi.restoreAllMocks();
  searchArchive.mockReset();
});

describe('the court cases on a case page', () => {
  it('are named as their own pages are, so their purge reaches the case page', async () => {
    const court_cases = ['https://jawafdehi.org/courtcase/special/099-cr-9001', 'special:099-CR-9002', null, '%E0/courtcase/%E0'];
    expect(courtCaseTails({ court_cases })).toEqual(['special/099-cr-9001']);
    expect(courtCaseTails(null)).toEqual([]);

    vi.spyOn(bundle, 'render').mockResolvedValue({
      html: '<main>x</main>',
      helmetContext: { helmet: { title: { toString: () => '<title data-rh="true">x</title>' } } },
      dehydratedState: { queries: [{ queryKey: ['case', 'sita-case'], state: { data: { slug: 'sita-case', court_cases } } }] },
      prefetch: { fulfilled: [['case', 'sita-case']], failed: [] },
    } as never);
    const page = await newEdgePages({ cache: {} }).fetch(new Request('https://jawafdehi.org/case/sita-case'));
    expect(page.status).toBe(200);
    expect(page.headers.get('Cache-Tag')?.split(',')).toContain(await pageTag('courtcase', 'special/099-cr-9001'));
  });
});

describe('shared case-link searches', () => {
  it.each([3, 4, 5, 10])('a big page holds every small page of %i rows whole', (size) => {
    for (let page = 1; page <= 60; page += 1) {
      const block = relatedBlock(page, size);
      expect((block.page - 1) * block.page_size + block.from).toBe((page - 1) * size);
      expect(block.from + size).toBeLessThanOrEqual(block.page_size);
      expect(block.page_size).toBeLessThanOrEqual(50);
    }
  });

  it('gives each case the links it had, from fewer searches', async () => {
    searchArchive.mockImplementation(search);
    const cache = new Map<string, ReturnType<typeof searchCaseLinks>>();
    const cached = (p: CaseLinksParams) => {
      const key = JSON.stringify(p);
      if (!cache.has(key)) cache.set(key, searchCaseLinks(p));
      return cache.get(key)!;
    };
    for (let n = 0; n < 40; n += 1) {
      const own = await caseRelatedCasesQuery(item(n)).queryFn();
      expect(own.length).toBeGreaterThan(0);
      expect(await caseRelatedCasesQuery(item(n), searchInBlocks(cached)).queryFn()).toEqual(own);
    }
    // 3 groups of 131 cases in pages of 48, 48 and 48, plus the counts.
    expect(cache.size).toBeLessThanOrEqual(10);
  });

  it('is asked for through the cached entrypoint, and tagged with every case in it', async () => {
    vi.spyOn(bundle, 'searchCaseLinks').mockResolvedValue({
      facets: {},
      links: [{ slug: 'ram-case-1', title: 'राम' }, null, { slug: 'सीता-मुद्दा', title: 'सीता' }],
    });
    let links: unknown;
    vi.spyOn(bundle, 'render').mockImplementation(async (_url, _seed, options) => {
      links = await options?.cachedCaseLinks?.({ type: 'case', page_size: 48, tags: ['bribery'] });
      return {
        html: '<main><a href="/case/ram-case-1/">राम</a></main>',
        helmetContext: { helmet: { title: { toString: () => '<title>T</title>' } } },
        dehydratedState: { queries: [] },
        prefetch: { fulfilled: [['case']], failed: [] },
      };
    });
    const responses: Response[] = [];
    const ctx = { cache: {}, exports: { EdgePages: { fetch: vi.fn() } } };
    const edgePages = newEdgePages(ctx);
    ctx.exports.EdgePages.fetch.mockImplementation(async (request: Request) => {
      const res = await edgePages.fetch(request);
      responses.push(res.clone());
      return res;
    });

    const page = await edgePages.fetch(new Request('https://jawafdehi.org/case/sita-case'));

    expect(links).toMatchObject({ links: [{ slug: 'ram-case-1' }, null, { slug: 'सीता-मुद्दा' }] });
    expect(responses).toHaveLength(1);
    expect(responses[0].headers.get('Cache-Tag')).toBe((await pageTags('case', ['ram-case-1', 'सीता-मुद्दा'])).join(','));
    expect(responses[0].headers.get('Cloudflare-CDN-Cache-Control')).toBe('max-age=21600');
    // The case page itself is purged with the cases it links to, too.
    const [linked] = await pageTags('case', ['ram-case-1']);
    expect(page.headers.get('Cache-Tag')?.split(',')).toContain(linked);
  });

  it('is never cached when the search fails, nor served to a reader', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const run = vi.spyOn(bundle, 'searchCaseLinks').mockRejectedValue(new Error('timeout'));
    const res = await newEdgePages({ cache: {} }).fetch(new Request('https://jawafdehi.org/_case-links?q=%7B%7D'));
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    run.mockClear();
    const env = { ASSETS: { fetch: async () => new Response('not found', { status: 404 }) } };
    await worker.fetch(new Request('https://jawafdehi.org/_case-links?q=%7B%7D'), env);
    expect(run).not.toHaveBeenCalled();
  });
});
