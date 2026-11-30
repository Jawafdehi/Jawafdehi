// SPDX-License-Identifier: Hippocratic-3.0
import { describe, it, expect, vi, afterEach } from 'vitest';

import worker from '../../worker';
import {
  NEWS_SITEMAP_LOC,
  SITE_SITEMAP_LOC,
  sitemapUpstreamPath,
  withCanonicalSlashes,
  withSiteSitemaps,
} from '../../worker/sitemap';

// jawafdehi.org/sitemap*.xml is the API's sitemap, proxied and cached, with the
// site's own /sitemap-site.xml and /sitemap-news.xml (static assets) put at the
// head of the index.

const API_INDEX =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  '<sitemap><loc>https://jawafdehi.org/sitemap-case.xml</loc></sitemap>' +
  '<sitemap><loc>https://jawafdehi.org/sitemap-material.xml?p=2</loc></sitemap>' +
  '</sitemapindex>';

function makeEnv() {
  return {
    ASSETS: {
      fetch: async (req: Request) =>
        new URL(req.url).pathname === '/'
          ? new Response('<!doctype html><html><head></head><body></body></html>', { status: 200 })
          : new Response('not found', { status: 404 }),
    },
  };
}

function stubApi(handler: (url: string) => Response) {
  const fetch = vi.fn(async (input: string | URL | Request) =>
    handler(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url),
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('sitemapUpstreamPath', () => {
  it('maps the index and API children, keeping only ?p', () => {
    expect(sitemapUpstreamPath('/sitemap.xml', '')).toBe('/sitemap.xml');
    expect(sitemapUpstreamPath('/sitemap-material.xml', '?p=3&utm_source=x')).toBe('/sitemap-material.xml?p=3');
    expect(sitemapUpstreamPath('/sitemap-case.xml', '')).toBe('/sitemap-case.xml');
  });

  it('leaves the static site sitemap and anything else alone', () => {
    expect(sitemapUpstreamPath('/sitemap-site.xml', '')).toBeNull();
    expect(sitemapUpstreamPath('/sitemap-news.xml', '')).toBeNull();
    expect(sitemapUpstreamPath('/sitemap-../x.xml', '')).toBeNull();
    expect(sitemapUpstreamPath('/sitemap.xml.gz', '')).toBeNull();
    expect(sitemapUpstreamPath('/sitemap-case.xml', '?p=0')).toBeNull();
    expect(sitemapUpstreamPath('/sitemap-case.xml', '?p=abc')).toBeNull();
  });
});

/** The <loc>s of an index, in order. */
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);

describe('withSiteSitemaps', () => {
  it('puts key pages, then posts, ahead of the API sections, which keep their order', () => {
    expect(locs(withSiteSitemaps(API_INDEX))).toEqual([
      'https://jawafdehi.org/sitemap-site.xml',
      'https://jawafdehi.org/sitemap-news.xml',
      'https://jawafdehi.org/sitemap-case.xml',
      'https://jawafdehi.org/sitemap-material.xml?p=2',
    ]);
  });

  it('inserts right after the <sitemapindex> open tag', () => {
    expect(withSiteSitemaps(API_INDEX)).toContain(
      '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        `<sitemap><loc>${SITE_SITEMAP_LOC}</loc></sitemap>` +
        `<sitemap><loc>${NEWS_SITEMAP_LOC}</loc></sitemap>` +
        '<sitemap><loc>https://jawafdehi.org/sitemap-case.xml</loc></sitemap>',
    );
  });

  it('is idempotent: never lists either child twice', () => {
    const once = withSiteSitemaps(API_INDEX);
    expect(withSiteSitemaps(once)).toBe(once);
  });

  it('moves a copy already in the index (the old Worker appended the site child) to the front', () => {
    const appended = API_INDEX.replace(
      '</sitemapindex>',
      `<sitemap>\n  <loc>${SITE_SITEMAP_LOC}</loc>\n  <lastmod>2026-11-01</lastmod>\n</sitemap></sitemapindex>`,
    );
    const out = withSiteSitemaps(appended);
    expect(locs(out)).toEqual([
      SITE_SITEMAP_LOC,
      NEWS_SITEMAP_LOC,
      'https://jawafdehi.org/sitemap-case.xml',
      'https://jawafdehi.org/sitemap-material.xml?p=2',
    ]);
    expect(out.endsWith('</sitemapindex>')).toBe(true);
  });

  it('leaves a body that is not a sitemap index alone', () => {
    expect(withSiteSitemaps('<urlset></urlset>')).toBe('<urlset></urlset>');
  });
});

describe('withCanonicalSlashes', () => {
  it('slashes case and entity locs, the canonical form of those pages', () => {
    const xml =
      '<url><loc>https://jawafdehi.org/case/some-slug</loc></url>' +
      '<url><loc>https://jawafdehi.org/entity/person/ram</loc></url>' +
      '<url><loc>https://jawafdehi.org/case/already/</loc></url>' +
      '<url><loc>https://jawafdehi.org/material/ag/10</loc></url>' +
      '<url><loc>https://jawafdehi.org/courtcase/special/081-cr-0154</loc></url>';
    expect(withCanonicalSlashes(xml)).toBe(
      '<url><loc>https://jawafdehi.org/case/some-slug/</loc></url>' +
        '<url><loc>https://jawafdehi.org/entity/person/ram/</loc></url>' +
        '<url><loc>https://jawafdehi.org/case/already/</loc></url>' +
        '<url><loc>https://jawafdehi.org/material/ag/10</loc></url>' +
        '<url><loc>https://jawafdehi.org/courtcase/special/081-cr-0154</loc></url>',
    );
  });

  it('slashes series locs, which the API lists from its series section', () => {
    expect(
      withCanonicalSlashes('<url><loc>https://jawafdehi.org/series/deepak-bhatta-affair</loc></url>'),
    ).toBe('<url><loc>https://jawafdehi.org/series/deepak-bhatta-affair/</loc></url>');
  });

  it('leaves sitemap index children alone', () => {
    expect(withCanonicalSlashes(API_INDEX)).toBe(API_INDEX);
  });
});

describe('the proxied sitemap', () => {
  it('serves the API index with the site children first, as XML', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetch = stubApi(() => new Response(API_INDEX, { status: 200, headers: { 'Content-Type': 'application/xml' } }));

    const res = await worker.fetch(new Request('https://jawafdehi.org/sitemap.xml'), makeEnv());

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/xml; charset=utf-8');
    expect(res.headers.get('Cache-Tag')).toBeNull();
    const body = await res.text();
    expect(locs(body)).toEqual([
      SITE_SITEMAP_LOC,
      NEWS_SITEMAP_LOC,
      'https://jawafdehi.org/sitemap-case.xml',
      'https://jawafdehi.org/sitemap-material.xml?p=2',
    ]);
    expect(fetch.mock.calls[0][0]).toBe('https://api.jawafdehi.org/sitemap.xml');
  });

  it('proxies a child page', async () => {
    const fetch = stubApi(() => new Response('<urlset/>', { status: 200, headers: { 'Content-Type': 'application/xml' } }));
    const res = await worker.fetch(new Request('https://jawafdehi.org/sitemap-material.xml?p=2'), makeEnv());
    expect(res.status).toBe(200);
    expect(fetch.mock.calls[0][0]).toBe('https://api.jawafdehi.org/sitemap-material.xml?p=2');
  });

  it('answers 503 with Retry-After when the API fails and nothing is cached', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubApi(() => new Response('upstream down', { status: 502, headers: { 'Content-Type': 'text/html' } }));
    const res = await worker.fetch(new Request('https://jawafdehi.org/sitemap.xml'), makeEnv());
    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe('300');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('passes a 404 through for an unknown section', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubApi(() => new Response('nope', { status: 404, headers: { 'Content-Type': 'text/html' } }));
    const res = await worker.fetch(new Request('https://jawafdehi.org/sitemap-nothing.xml'), makeEnv());
    expect(res.status).toBe(404);
  });
});
