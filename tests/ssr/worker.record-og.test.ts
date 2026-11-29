import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

import worker from '../../worker';

// Case and series pages used to unfurl as the site-wide banner: the case's own
// picture never reached a preview. The API now composes a card per record
// (cases/record_og_cards.py); the page's og:image points at
// /assets/og/{case,series}/<slug>.jpg, which this Worker proxies. These pin the
// route and the case head the Worker injects when the edge render cannot run.

const INDEX_HTML =
  '<!doctype html><html><head>' +
  '<title>Jawafdehi</title>' +
  '<meta property="og:url" content="https://jawafdehi.org/" />' +
  '<meta property="og:image" content="https://jawafdehi.org/assets/social-preview.png" />' +
  '</head><body></body></html>';

// Fictional, per this repo's fixture rule.
const CASE = {
  title: 'नमुना नगरपालिका खरिद प्रकरण',
  slug: 'namuna-nagarpalika-kharid',
  state: 'PUBLISHED',
  description: 'नमुना विवरण।',
  updated_at: '2026-11-28T00:00:00Z',
  created_at: '2026-11-01T00:00:00Z',
  banner_url: '',
  thumbnail_url: '',
  thumbnail: { src: 'https://s3.jawafdehi.org/case_uploads/abc.webp' },
};

function makeEnv() {
  return {
    EDGE_SSR: 'off',
    ASSETS: {
      fetch: async (req: Request) =>
        new URL(req.url).pathname === '/'
          ? new Response(INDEX_HTML, { status: 200, headers: { 'content-type': 'text/html' } })
          : new Response('not found', { status: 404 }),
    },
  };
}

function urlOf(input: string | URL | Request): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
}

let calls: string[] = [];

function stubApi(options: { cardStatus?: number; cardThrows?: boolean; caseBody?: object } = {}) {
  const { cardStatus = 200, cardThrows = false, caseBody = CASE } = options;
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = urlOf(input);
      calls.push(url);
      if (url.includes('/og-card.jpg')) {
        if (cardThrows) throw new Error('upstream unreachable');
        return new Response(cardStatus === 200 ? new Uint8Array([0xff, 0xd8, 0xff]) : null, {
          status: cardStatus,
          headers: cardStatus === 200 ? { 'Content-Type': 'image/jpeg' } : {},
        });
      }
      if (url.includes('/api/cases/')) {
        return new Response(JSON.stringify(caseBody), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('not found', { status: 404 });
    }),
  );
}

beforeEach(() => {
  vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const get = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(`https://jawafdehi.org${path}`, init), makeEnv() as never);

describe('the case and series card routes', () => {
  it.each([
    ['case', '/assets/og/case/namuna-case.jpg', 'https://api.jawafdehi.org/api/cases/namuna-case/og-card.jpg'],
    ['series', '/assets/og/series/namuna-affair.jpg', 'https://api.jawafdehi.org/api/series/namuna-affair/og-card.jpg'],
  ])('proxies the %s card from the API', async (_kind, path, upstream) => {
    stubApi();
    const response = await get(path);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/jpeg');
    expect(response.headers.get('Cache-Control')).toContain('max-age=86400');
    expect(calls).toContain(upstream);
  });

  it('drops the ?v= version from the API call', async () => {
    stubApi();
    await get('/assets/og/series/namuna-affair.jpg?v=t0abcd');
    expect(calls).toEqual(['https://api.jawafdehi.org/api/series/namuna-affair/og-card.jpg']);
  });

  it.each([
    ['the API answers 404', { cardStatus: 404 }],
    ['the API answers 503 (no text shaping)', { cardStatus: 503 }],
    ['the API is unreachable', { cardThrows: true }],
  ])('falls back to the site banner when %s', async (_why, options) => {
    stubApi(options);
    const response = await get('/assets/og/case/namuna-case.jpg');
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://jawafdehi.org/assets/social-preview.png');
  });

  it.each(['..', '%2E%2E', 'a%2F..%2Fb', 'नमुना'])(
    'refuses the slug %s without calling the API',
    async (slug) => {
      stubApi();
      const response = await get(`/assets/og/case/${slug}.jpg`);
      expect(response.status).toBe(302);
      expect(calls).toEqual([]);
    },
  );

  it('answers only GET and HEAD', async () => {
    stubApi();
    const response = await get('/assets/og/series/namuna-affair.jpg', { method: 'POST' });
    expect(response.status).toBe(405);
  });
});

describe('the case head the Worker injects', () => {
  it('points og:image at the composed card for a published case', async () => {
    stubApi();
    const html = await (await get('/case/namuna-nagarpalika-kharid/')).text();
    const v = Math.floor(Date.parse(CASE.updated_at) / 1000).toString(36);
    expect(html).toContain(
      `<meta property="og:image" content="https://jawafdehi.org/assets/og/case/namuna-nagarpalika-kharid.jpg?v=${v}" />`,
    );
    expect(html).toContain('<meta property="og:image:width" content="1200" />');
    expect(html).toContain('<meta property="og:image:height" content="630" />');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).not.toContain('social-preview.png');
  });

  it("keeps an in-review case on its own picture", async () => {
    stubApi({ caseBody: { ...CASE, state: 'IN_REVIEW' } });
    const html = await (await get('/case/namuna-nagarpalika-kharid/')).text();
    expect(html).toContain(
      '<meta property="og:image" content="https://s3.jawafdehi.org/case_uploads/abc.webp" />',
    );
    expect(html).not.toContain('/assets/og/case/');
  });
});
