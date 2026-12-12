// SPDX-License-Identifier: Hippocratic-3.0
// Pure builders for the site's two own child sitemaps, written at build time by
// scripts/sitemap.ts and listed FIRST in jawafdehi.org/sitemap.xml by the Worker
// (worker/sitemap.ts, withSiteSitemaps):
//
//   dist/sitemap-site.xml  the site's pages: the key pages first at priority 1.0,
//                          in KEY_PAGES order, then every other pre-rendered page
//                          at 0.5.
//   dist/sitemap-news.xml  every CMS article and product post, newest first, at
//                          0.9, with the post's own date as <lastmod>.
//
// Every <loc> is the page's own rel=canonical, character for character: a
// sitemap that names a redirect or a duplicate asks crawlers to index the wrong
// URL. Pre-rendered pages (and the product posts, which are pre-rendered too)
// are served at <path>/index.html, so their slashless form 307s and they are
// listed WITH the slash. CMS articles (/updates/<slug>, /blog/<slug>) are not
// pre-rendered and are canonical WITHOUT one (UpdateDetail's <Seo>, via
// articlePath).
import {
  PRE_RENDERED_STATIC_ROUTES,
  shouldIncludeStaticRouteInSitemap,
  type StaticSiteRoute,
} from '../src/data/site-routes.ts';
import { WHATS_NEW, whatsNewPostPath, type WhatsNewEntry } from '../src/data/whats-new.ts';
import { articlePath } from '../src/lib/article-path.ts';
import { crawlableListing, listingPath } from '../src/lib/crawlable-listing.ts';
import { hubPath, type HubKind } from '../src/lib/browse-hubs.ts';
import type { ArticleListItem } from './cms-types.ts';

export const SITE_ORIGIN = 'https://jawafdehi.org';

/**
 * The pages the site most wants crawled, in order. A static path is listed only
 * while it is a pre-rendered sitemap route (so /data-quality/ appears the build
 * after it gets its static-page meta block, and never while it is a client-only
 * shell with no canonical); /search/?type=case is the edge-rendered case
 * listing, canonical to itself (ArchiveSearch's <Seo>, via listingPath). /cases/
 * is NOT here: it 301s to /search/?type=case.
 */
export const KEY_PAGES = ['/', '/search/?type=case', '/data-quality/', '/about/', '/faq/'] as const;

export const KEY_PAGE_PRIORITY = '1.0';
export const OTHER_PAGE_PRIORITY = '0.5';
export const NEWS_PRIORITY = '0.9';

export type SitemapUrl = {
  /** Site-relative path (with any query string), unescaped. */
  path: string;
  priority: string;
  /** YYYY-MM-DD. */
  lastmod?: string;
};

export function xmlEscape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Prerendered routes are served from <path>/index.html, so the edge 307s the
// slashless form. Advertising the redirecting URL in the sitemap — and in
// rel=canonical — asks crawlers to index a redirect. Measured against
// production 2026-08-11: 17 of 90 sitemap URLs were 307ing, all of them static
// routes. Whenever a route starts being pre-rendered, its sitemap and canonical
// forms have to move with it.
export function withTrailingSlash(path: string): string {
  return path === '/' || path.endsWith('/') ? path : `${path}/`;
}

/** A key page that is a crawlable listing URL, in its own canonical form. */
function isCanonicalListing(path: string): boolean {
  const url = new URL(path, SITE_ORIGIN);
  const listing = crawlableListing(url.pathname, url.search);
  return listing !== null && listingPath(listing) === path;
}

/** dist/sitemap-site.xml's URLs: the key pages, then the other static pages. */
export function sitePageUrls(routes: readonly StaticSiteRoute[] = PRE_RENDERED_STATIC_ROUTES): SitemapUrl[] {
  const pages = routes.filter(shouldIncludeStaticRouteInSitemap).map((r) => withTrailingSlash(r.path));
  const available = new Set(pages);
  const key = KEY_PAGES.filter((p) => (p.includes('?') ? isCanonicalListing(p) : available.has(p)));
  const keySet = new Set<string>(key);
  return [
    ...key.map((path) => ({ path, priority: KEY_PAGE_PRIORITY })),
    ...pages.filter((p) => !keySet.has(p)).map((path) => ({ path, priority: OTHER_PAGE_PRIORITY })),
  ];
}

/** Case hub pages (/browse/…): an index then each hub, after the key pages. */
export const HUB_PRIORITY = '0.7';

/**
 * The hub pages' URLs: /browse/ and the first page of every listed hub. Later
 * ?page= pages are reached from each hub's own pager links, not the sitemap.
 */
export function hubUrls(hubs: readonly { kind: HubKind; id: string }[]): SitemapUrl[] {
  if (hubs.length === 0) return [];
  return [
    { path: hubPath('index'), priority: HUB_PRIORITY },
    { path: hubPath('district-map'), priority: HUB_PRIORITY },
    ...hubs.map((h) => ({ path: hubPath({ ...h, page: 1 }), priority: HUB_PRIORITY })),
  ];
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}/;

function ymd(value: string | null | undefined): string | undefined {
  return value && YMD_RE.test(value) ? value.slice(0, 10) : undefined;
}

/**
 * The CMS list's best "last changed" date for an article: its last publish when
 * the list carries one (Wagtail's `meta.last_published_at`; the v2 list API does
 * not expose it today, so this falls through), else the article's own date,
 * else its first publish.
 */
export function articleLastmod(article: Pick<ArticleListItem, 'date' | 'meta'>): string | undefined {
  const meta = article.meta as ArticleListItem['meta'] & { last_published_at?: string | null };
  return ymd(meta.last_published_at) ?? ymd(article.date) ?? ymd(meta.first_published_at);
}

/** dist/sitemap-news.xml's URLs: CMS articles and product posts, newest first. */
export function newsUrls(
  articles: readonly ArticleListItem[],
  posts: readonly WhatsNewEntry[] = WHATS_NEW,
): SitemapUrl[] {
  const items = [
    ...articles
      .filter((a) => a.meta.slug)
      .map((a) => ({ path: articlePath(a), priority: NEWS_PRIORITY, lastmod: articleLastmod(a) })),
    ...posts.map((p) => ({
      path: withTrailingSlash(whatsNewPostPath(p.id)),
      priority: NEWS_PRIORITY,
      lastmod: ymd(p.date),
    })),
  ];
  // Newest first; undated last. A stable sort keeps the CMS's own -date order
  // (and the changelog's) for ties.
  return items.sort((a, b) => (b.lastmod ?? '').localeCompare(a.lastmod ?? ''));
}

// <title> is not a valid child of <url> in the sitemaps.org 0.9 schema, so it
// is not emitted. lastmod is optional: omitting it is honest when we have no
// real modification date, whereas stamping every URL with today's date trains
// crawlers to ignore the field.
export function urlsetXml(urls: readonly SitemapUrl[]): string {
  const entries = urls.map(({ path, priority, lastmod }) => {
    const lines = [`    <loc>${xmlEscape(`${SITE_ORIGIN}${path}`)}</loc>`];
    if (lastmod) lines.push(`    <lastmod>${lastmod}</lastmod>`);
    lines.push(`    <priority>${priority}</priority>`);
    return ['  <url>', ...lines, '  </url>'].join('\n');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n');
}
