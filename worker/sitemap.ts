// SPDX-License-Identifier: Hippocratic-3.0
// jawafdehi.org/sitemap*.xml, served from the API (JAW-80, design S1).
//
// The API's discovery app owns the record list: a sitemap index at
// api.jawafdehi.org/sitemap.xml with one child per record type, 50k URLs per
// child file, listing only what is public (PUBLISHED cases, LISTED materials,
// name-gated court cases, live entities, public case series), every <loc> already on jawafdehi.org.
// The Worker proxies it under the site's own host — crawlers only trust a
// sitemap for URLs on the host that serves it — and adds the two children the
// API does not know about, both written by scripts/sitemap.ts at build time and
// served as static assets: /sitemap-site.xml (the site's own pages, key pages
// first) and /sitemap-news.xml (CMS articles and product posts). They go FIRST
// in the index, ahead of the API's record sections: crawlers with a small budget
// read an index top-down, and the key pages and posts are what the site wants
// discovered first.

export const API_ORIGIN = 'https://api.jawafdehi.org';
export const SITE_SITEMAP_LOC = 'https://jawafdehi.org/sitemap-site.xml';
export const NEWS_SITEMAP_LOC = 'https://jawafdehi.org/sitemap-news.xml';
/** The site's own children, in index order: key pages, then posts. */
export const OWN_SITEMAP_LOCS = [SITE_SITEMAP_LOC, NEWS_SITEMAP_LOC] as const;

// One hour at the edge, a day of stale-while-revalidate, a week of
// stale-if-error: the API's own sitemap cache follows an hourly stats refresh,
// and a crawler is better served a day-old index than a 503.
export const SITEMAP_CDN_CACHE_CONTROL =
  'max-age=3600, stale-while-revalidate=86400, stale-if-error=604800';
export const SITEMAP_BROWSER_CACHE_CONTROL = 'public, max-age=3600';

/** The index and one child page can take a while to build on a cold API cache. */
export const SITEMAP_FETCH_TIMEOUT_MS = 25_000;

const INDEX_RE = /^\/sitemap\.xml$/;
// `site` and `news` are ours (static assets), never the API's.
const CHILD_RE = /^\/sitemap-(?!(?:site|news)\.xml$)([a-z0-9_-]{1,40})\.xml$/;

/**
 * The API path (with the only query parameter it honours, `p`) for a sitemap
 * request, or null when the path is not a proxied sitemap. The path is also the
 * cache key, so anything else in the query string is dropped rather than
 * allowed to split the cache.
 */
export function sitemapUpstreamPath(pathname: string, search: string): string | null {
  if (!INDEX_RE.test(pathname) && !CHILD_RE.test(pathname)) return null;
  const page = new URLSearchParams(search).get('p');
  if (page === null) return pathname;
  if (!/^[1-9]\d{0,4}$/.test(page)) return null;
  return `${pathname}?p=${page}`;
}

const OPEN_INDEX_RE = /<sitemapindex\b[^>]*>/;
// One <sitemap> entry naming either of OWN_SITEMAP_LOCS (any <lastmod> inside it
// included). Kept in step with those two constants by the tests.
const OWN_ENTRY_RE =
  /\s*<sitemap>\s*<loc>https:\/\/jawafdehi\.org\/sitemap-(?:site|news)\.xml<\/loc>[\s\S]*?<\/sitemap>/g;

/**
 * Put the site's own children at the head of the API's index: sitemap-site.xml
 * (key pages), then sitemap-news.xml (posts), then the API's sections in the
 * order the API gives them. Idempotent: any copy of our entries already in the
 * input (an older Worker appended sitemap-site.xml at the end) is dropped
 * first, so each appears exactly once and always in front.
 */
export function withSiteSitemaps(indexXml: string): string {
  const open = OPEN_INDEX_RE.exec(indexXml);
  if (!open) return indexXml;
  const at = open.index + open[0].length;
  const head = indexXml.slice(0, at);
  const rest = indexXml.slice(at).replace(OWN_ENTRY_RE, '');
  const entries = OWN_SITEMAP_LOCS.map((loc) => `<sitemap><loc>${loc}</loc></sitemap>`).join('');
  return `${head}${entries}${rest}`;
}

// The API lists every record by its @id IRI, which has no trailing slash. The
// site's canonical case, entity and series URLs DO end in a slash (CaseDetail,
// EntityRecordProfile and SeriesDetail <Seo>, the slash redirects in
// worker.ts): the slashless form redirects. A sitemap must name the canonical
// URL, not a redirect or a duplicate, so those families are slashed here.
// Materials and court cases are canonical without the slash and pass through
// untouched.
//
// Series appear once the API lists them (its `series` section,
// /sitemap-series.xml). Until then the API index simply has no such child and
// nothing here changes.
const SLASHED_LOC_RE = /<loc>(https:\/\/jawafdehi\.org\/(?:case|entity|series)\/[^<]*?[^/<])<\/loc>/g;

export function withCanonicalSlashes(xml: string): string {
  return xml.replace(SLASHED_LOC_RE, (_, loc: string) => `<loc>${loc}/</loc>`);
}
