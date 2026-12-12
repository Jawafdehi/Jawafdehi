// SPDX-License-Identifier: Hippocratic-3.0
/**
 * How many clicks does a search engine need to reach each case? This crawls a
 * deployment the way a crawler that runs no JavaScript does: start at `/`,
 * fetch the server HTML, follow only plain `<a href>` links on the same host,
 * breadth first, to a fixed depth. Then it compares the case pages it reached
 * against every case URL in /sitemap-case.xml.
 *
 * Exits non-zero when the share reached is below the threshold, so it can gate
 * a deploy. The target (SEO investigation, 11 Dec 2026): every published case
 * within 4 clicks of the home page.
 *
 *   bun run scripts/crawl-depth-check.ts <base-url> [--depth 4] [--threshold 1] [--concurrency 8]
 *
 * Only pages that can lead to cases are fetched: the home page, /new-cases/,
 * case listings, case pages and entity pages (with their ?page=N). Everything
 * else is counted as a link but not followed, which keeps a crawl of ~3k cases
 * to a few thousand requests.
 */

export const UA = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html) jawafdehi-crawl-depth-check";

/** Every `href` of an `<a>` in the HTML, entity-decoded, in document order. */
export function anchorHrefs(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) {
    out.push((m[1] ?? m[2] ?? m[3] ?? "").replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/").replace(/&#47;/g, "/"));
  }
  return out;
}

/** A link resolved against `from`, on `origin` only, without the fragment; null otherwise. */
export function sameOrigin(href: string, from: string, origin: string): string | null {
  if (!href || /^(mailto|tel|javascript|data):/i.test(href)) return null;
  try {
    const url = new URL(href, from);
    if (url.origin !== origin) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

/** The case slug a URL names (`/case/<slug>/`), or null. */
export function caseSlug(url: string): string | null {
  const m = new URL(url).pathname.match(/^\/case\/([^/]+)\/?$/);
  return m ? decodeURIComponent(m[1]) : null;
}

/** Whether a page is worth fetching: one that can link on to cases. */
export function followable(url: string): boolean {
  const { pathname, searchParams } = new URL(url);
  if (pathname === "/" || pathname === "/new-cases/" || pathname === "/new-cases") return true;
  if (/^\/case\/[^/]+\/?$/.test(pathname)) return true;
  if (/^\/entity\/.+/.test(pathname)) return [...searchParams.keys()].every((k) => k === "page");
  if (/^\/search\/?$/.test(pathname)) return searchParams.get("type") === "case" && [...searchParams.keys()].every((k) => k === "type" || k === "page");
  return false;
}

/** Every `<loc>` in a sitemap. */
export function sitemapLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
}

/** The case slugs a case sitemap lists, deduped. Empty for anything else. */
export function sitemapCaseSlugs(xml: string): string[] {
  return [...new Set(sitemapLocs(xml).flatMap((loc) => {
    try {
      const slug = caseSlug(loc);
      return slug ? [slug] : [];
    } catch {
      return [];
    }
  }))];
}

export interface CrawlResult {
  /** Case slug → clicks from the start page. */
  caseDepth: Map<string, number>;
  fetched: number;
  failed: string[];
}

/**
 * Breadth-first crawl from `start`, following `<a href>` on its origin to
 * `maxDepth` clicks. `fetchHtml` is injected so the walk is testable.
 */
export async function crawl(
  start: string,
  maxDepth: number,
  fetchHtml: (url: string) => Promise<string | null>,
  concurrency = 8,
  onProgress?: (depth: number, frontier: number, cases: number) => void,
): Promise<CrawlResult> {
  const origin = new URL(start).origin;
  const seen = new Set<string>([start]);
  const caseDepth = new Map<string, number>();
  const failed: string[] = [];
  let fetched = 0;
  let frontier = [start];
  const startSlug = caseSlug(start);
  if (startSlug) caseDepth.set(startSlug, 0);

  for (let depth = 0; depth < maxDepth && frontier.length > 0; depth += 1) {
    onProgress?.(depth, frontier.length, caseDepth.size);
    const next: string[] = [];
    let i = 0;
    const worker = async () => {
      while (i < frontier.length) {
        const url = frontier[i++];
        const html = await fetchHtml(url);
        fetched += 1;
        if (html === null) {
          failed.push(url);
          continue;
        }
        for (const href of anchorHrefs(html)) {
          const link = sameOrigin(href, url, origin);
          if (!link) continue;
          const slug = caseSlug(link);
          if (slug && !caseDepth.has(slug)) caseDepth.set(slug, depth + 1);
          // Normalise /case/x and /case/x/ to one page to fetch.
          const key = slug ? `${origin}/case/${encodeURIComponent(slug)}/` : link;
          if (seen.has(key) || !followable(key)) continue;
          seen.add(key);
          next.push(key);
        }
      }
    };
    await Promise.all(Array.from({ length: concurrency }, worker));
    frontier = next;
  }
  return { caseDepth, fetched, failed };
}

/** Share of `expected` slugs reached within `depth` clicks, and the ones missed. */
export function coverage(expected: readonly string[], caseDepth: Map<string, number>, depth: number) {
  const missed = expected.filter((slug) => !((caseDepth.get(slug) ?? Infinity) <= depth));
  const reached = expected.length - missed.length;
  return { reached, total: expected.length, share: expected.length ? reached / expected.length : 1, missed };
}

function arg(args: string[], name: string, fallback: string): string {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

async function fetchText(url: string, attempts = 3): Promise<string | null> {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html,application/xml" }, redirect: "follow" });
      if (res.ok) return await res.text();
      if (res.status === 404 || res.status === 410) return null;
    } catch {
      // retried below
    }
    await new Promise((r) => setTimeout(r, 1000 * attempt));
  }
  return null;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const base = (args.find((a) => !a.startsWith("--") && /^https?:\/\//.test(a)) ?? "https://jawafdehi.org").replace(/\/+$/, "");
  const depth = Number(arg(args, "depth", "4"));
  const threshold = Number(arg(args, "threshold", "1"));
  const concurrency = Number(arg(args, "concurrency", "8"));

  // The sitemap names production URLs; compare by slug, so a preview works too.
  const sitemap = await fetchText(`${base}/sitemap-case.xml`);
  if (!sitemap) throw new Error(`could not read ${base}/sitemap-case.xml`);
  const expected = sitemapCaseSlugs(sitemap);
  // Fail closed: an HTML fallback or an empty sitemap must not read as 100%.
  if (expected.length === 0) throw new Error(`no case URLs found in ${base}/sitemap-case.xml`);

  const started = Date.now();
  const result = await crawl(`${base}/`, depth, (url) => fetchText(url), concurrency, (d, n, c) =>
    console.error(`[crawl] depth ${d}: fetching ${n} pages (${c} cases seen so far)`),
  );
  const { reached, total, share, missed } = coverage(expected, result.caseDepth, depth);
  const byDepth = new Map<number, number>();
  for (const slug of expected) {
    const d = result.caseDepth.get(slug);
    if (d !== undefined && d <= depth) byDepth.set(d, (byDepth.get(d) ?? 0) + 1);
  }

  console.log(`base: ${base}`);
  console.log(`pages fetched: ${result.fetched} (${result.failed.length} failed) in ${Math.round((Date.now() - started) / 1000)} s`);
  console.log(`sitemap cases reached within ${depth} clicks: ${reached} / ${total} (${(share * 100).toFixed(1)}%)`);
  console.log(`by clicks: ${[...byDepth.entries()].sort((a, b) => a[0] - b[0]).map(([d, n]) => `${d}: ${n}`).join(", ")}`);
  if (missed.length) console.log(`missed (first 20): ${missed.slice(0, 20).join(" ")}`);
  if (result.failed.length) console.log(`failed (first 10): ${result.failed.slice(0, 10).join(" ")}`);
  if (share < threshold) {
    console.error(`FAIL: ${(share * 100).toFixed(1)}% is below the ${(threshold * 100).toFixed(1)}% threshold`);
    process.exit(1);
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exit(2);
  });
}
