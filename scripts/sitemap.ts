// The site's OWN pages and posts, as two child sitemaps: dist/sitemap-site.xml
// (key pages first, then the other static pages) and dist/sitemap-news.xml (CMS
// articles and product posts, newest first). What goes in each, in what order
// and at what priority is scripts/sitemap-xml.ts; this file fetches and writes.
//
// Record pages (cases, entities, materials, court cases) are not listed here.
// The API owns that list: its sitemap index (api.jawafdehi.org/sitemap.xml,
// 50k URLs per child file, only published / listed / name-gated records) is what
// the Worker serves at jawafdehi.org/sitemap.xml, with these two files put at
// the head of it (worker/sitemap.ts). So this script does not walk the case
// archive: the CMS article list is all it fetches, and the build stops
// depending on the archive being fast (JAW-80).
import { writeFile, mkdir } from 'fs/promises';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { buildAuthHeaders } from './build-auth.ts';
import { fetchWithRetry } from './build-fetch.ts';
import type { ArticleListItem, WagtailListResponse } from './cms-types.ts';
import { hubUrls, newsUrls, sitePageUrls, urlsetXml, type SitemapUrl } from './sitemap-xml.ts';
import { OFFICES, hubFilter, listedHubs, scopeApplied, type FacetCount } from '../src/lib/browse-hubs.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const API_BASE = process.env.VITE_JAWAFDEHI_API_BASE_URL || 'https://api.jawafdehi.org/api';
const CMS_BASE = `${API_BASE}/cms/v2`;

async function fetchWithTimeout(url: string): Promise<Response> {
  // Authenticated when the build has credentials, so these few calls land in
  // the build's own throttle bucket — see scripts/build-auth.ts.
  //
  // Retried with backoff (scripts/build-fetch.ts): production build 38a68552
  // failed in this script on one 10 s API timeout.
  const headers = await buildAuthHeaders();
  return fetchWithRetry(url, { headers });
}

async function fetchAllArticles(): Promise<ArticleListItem[]> {
  const all: ArticleListItem[] = [];
  const limit = 20;
  let offset = 0;
  let totalCount: number | null = null;

  do {
    const url = new URL(`${CMS_BASE}/pages/`);
    url.searchParams.set('type', 'content.ArticlePage');
    url.searchParams.set('fields', 'title,category,date,excerpt,thumbnail');
    url.searchParams.set('order', '-date');
    url.searchParams.set('limit', String(limit));
    if (offset > 0) {
      url.searchParams.set('offset', String(offset));
    }

    const res = await fetchWithTimeout(url.toString());
    if (!res.ok) throw new Error(`CMS API error ${res.status}`);
    const data: WagtailListResponse<ArticleListItem> = await res.json();
    totalCount = data.meta.total_count;
    all.push(...data.items);

    if (data.items.length === 0) {
      break;
    }
    offset += data.items.length;
  } while (totalCount == null || offset < totalCount);

  return all;
}

interface SearchSlice {
  count: number;
  facets?: { tags?: FacetCount[]; district?: FacetCount[] };
  results: { extra?: { office_type?: string[] } }[];
}

async function searchCases(params: Record<string, string[]>): Promise<SearchSlice> {
  const url = new URL(`${API_BASE}/search/`);
  url.searchParams.set('type', 'case');
  url.searchParams.set('page_size', '1');
  for (const [key, values] of Object.entries(params)) for (const v of values) url.searchParams.append(key, v);
  const res = await fetchWithTimeout(url.toString());
  if (!res.ok) throw new Error(`search API error ${res.status}`);
  return res.json();
}

/** The hubs worth a sitemap entry, from the same counts /browse/ lists. */
async function fetchHubs() {
  const ids = Object.keys(OFFICES);
  const [all, ...offices] = await Promise.all([
    searchCases({}),
    ...ids.map((id) => searchCases(hubFilter({ kind: 'office', id }))),
  ]);
  const officeCounts = Object.fromEntries(
    ids.map((id, i) => [id, scopeApplied({ kind: 'office', id }, offices[i]) ? offices[i].count : 0]),
  );
  return listedHubs(all.facets ?? {}, officeCounts);
}

async function main() {
  // A reachable CMS is a hard requirement: a sitemap that silently omits every
  // update would hide a whole section from search engines while the build stays
  // green. Fetch failures abort instead.
  let articles: ArticleListItem[] = [];
  try {
    articles = await fetchAllArticles();
    console.log(`[sitemap] Fetched ${articles.length} CMS articles`);
  } catch (err) {
    console.error(
      `[sitemap] FATAL: could not fetch CMS articles from ${CMS_BASE}. ` +
      `Refusing to write a sitemap missing every update. ` +
      `Check the CMS API is reachable and VITE_JAWAFDEHI_API_BASE_URL is correct.`,
      err,
    );
    process.exit(1);
  }

  // Not dist/sitemap.xml: a file there would be served by the assets binding
  // ahead of the Worker and hide the API's index (assets answer first).
  // The case hubs (/browse/…). Fatal like the CMS fetch: a sitemap that
  // silently drops every hub hides the crawl path they exist to be.
  let hubs: Awaited<ReturnType<typeof fetchHubs>> = [];
  try {
    hubs = await fetchHubs();
    console.log(`[sitemap] ${hubs.length} case hubs`);
  } catch (err) {
    console.error('[sitemap] FATAL: could not list the case hubs from the search API.', err);
    process.exit(1);
  }

  await writeSitemap('sitemap-site.xml', [...sitePageUrls(), { path: '/lists/water/', priority: '0.5' }, { path: '/lists/evidence-for-lawmaking/', priority: '0.5' }, ...hubUrls(hubs)]);
  await writeSitemap('sitemap-news.xml', newsUrls(articles));
}

async function writeSitemap(name: string, urls: SitemapUrl[]): Promise<void> {
  const outPath = join(ROOT, 'dist', name);
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, urlsetXml(urls), 'utf-8');
  console.log(`[sitemap] Written to ${outPath} (${urls.length} entries)`);
}

main().catch((err) => {
  console.error('[sitemap] Fatal error:', err);
  process.exit(1);
});
