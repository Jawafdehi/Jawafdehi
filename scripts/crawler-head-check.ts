// SPDX-License-Identifier: Hippocratic-3.0
/**
 * What does a search engine actually get from production? This fetches a sample
 * of record pages AS GOOGLEBOT and fails if any of them would be indexed blank.
 * It is not Google, so some pages answer it with a human check instead. Those say
 * nothing about the page and are reported as not measured; the run fails when too
 * few cases could be measured, or a blind check would look green.
 *
 * It exists because of 2026-11-20 → 11-23. A dev-only element added to
 * CaseDetail's query key made every one of 2,847 case pages serve crawlers its
 * loading skeleton: an empty <title>, no description, no canonical, 1,531
 * characters of navbar and footer. Every unit test was green, every build was
 * green, the site looked fine in a browser — and it took three days and a manual
 * curl to notice. Nothing was looking at what a crawler is served.
 *
 * Deliberately black-box: it reads the same sitemaps and the same HTML a
 * crawler does, through Cloudflare, cache and all. A stale bad page in the edge
 * cache is still a bad page.
 *
 *   bun run scripts/crawler-head-check.ts [base-url] [samples-per-type]
 */

export interface HeadVerdict {
  ok: boolean;
  problems: string[];
  title: string;
  /** We got a check or a limit page instead of the record: neither good nor broken. */
  notMeasured?: true;
}

/** Visible text length of the body: no scripts, no tags, whitespace collapsed. */
export function bodyTextLength(html: string): number {
  const body = html.split(/<\/head>/i).slice(1).join(" ") || html;
  return body
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim().length;
}

/**
 * Every `<tag ...>` of one kind, with its attributes parsed: any order, double,
 * single or no quotes, names lower-cased. A crawler accepts all of these, so a
 * check that only accepted one spelling would raise a false outage the day a
 * serializer changed its quoting.
 */
export function tagAttributes(html: string, tag: string): Record<string, string>[] {
  const tags = html.match(new RegExp(`<${tag}\\b[^>]*>`, "gi")) ?? [];
  return tags.map((t) => {
    const attrs: Record<string, string> = {};
    for (const m of t.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)) {
      attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
    }
    return attrs;
  });
}

/**
 * The verdict on one page's HTML. Every check is something the 2026-11-20
 * outage failed: it shipped an empty <title>, no meta description, no canonical
 * and CaseDetail's `aria-busy` skeleton, with a body of chrome only.
 */
/** An absolute URL compared the way a canonical should be: scheme, host and path, trailing slash ignored. */
function comparableUrl(url: string): string | null {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch {
    return null;
  }
}

/** Cloudflare's own check instead of the page, whatever its status. */
export function isCloudflareChallenge(html: string): boolean {
  return /<title>\s*Just a moment\.\.\.\s*<\/title>/i.test(html);
}

/** The site's own check or limit page (worker/limit-page.ts). Only with its status: a 200 is a page to judge. */
const isOwnCheck = (status: number, html: string): boolean =>
  (status === 403 || status === 429) && html.includes("challenges.cloudflare.com");

export function checkHead(html: string, minBodyChars = 2500, requestedUrl?: string): HeadVerdict {
  const problems: string[] = [];
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").trim();
  if (!title) problems.push("empty or missing <title>");

  const canonicals = tagAttributes(html, "link").filter(
    (a) =>
      (a.rel ?? "").toLowerCase().split(/\s+/).includes("canonical") &&
      /^https?:\/\/\S+$/i.test(a.href ?? ""),
  );
  if (!canonicals.length) problems.push("no rel=canonical");
  // A page that names ANOTHER URL as canonical is, to a search engine, a copy of
  // that URL. On 2026-11-24 a case URL was served the pre-rendered homepage —
  // a title, a description, a canonical and a long body, so it passed every
  // check above — with canonical=/. The record a sitemap lists must name itself.
  if (requestedUrl && canonicals.length) {
    const want = comparableUrl(requestedUrl);
    const got = canonicals.map((a) => a.href ?? "");
    if (!got.some((href) => comparableUrl(href) === want)) {
      problems.push(`canonical is ${got.join(", ")}, not this page (${requestedUrl})`);
    }
  }
  const description = tagAttributes(html, "meta").some(
    (a) => (a.name ?? "").toLowerCase() === "description" && (a.content ?? "").trim() !== "",
  );
  if (!description) problems.push("empty or missing meta description");
  if (/aria-busy="true"/i.test(html)) {
    problems.push('loading skeleton (aria-busy="true") in the served HTML');
  }
  const chars = bodyTextLength(html);
  if (chars < minBodyChars) {
    problems.push(`body is ${chars} chars of text (< ${minBodyChars}): chrome only?`);
  }

  return { ok: problems.length === 0, problems, title };
}

/**
 * The verdict on one fetched sitemap URL. A sitemap must list FINAL URLs, so a
 * redirect is itself a finding — and following it would let whatever page
 * answered (a homepage, a fallback) pass for the record that did not.
 */
export function pageVerdict(
  status: number,
  html: string,
  location: string | null,
  minBodyChars: number,
  requestedUrl?: string,
  /** The `cf-mitigated` header: "challenge" on Cloudflare's own check. */
  mitigated: string | null = null,
): HeadVerdict {
  if (mitigated === "challenge" || isCloudflareChallenge(html) || isOwnCheck(status, html)) {
    return { ok: false, notMeasured: true, problems: [`not measured: HTTP ${status}, a human check or a limit`], title: "" };
  }
  if (status === 200) return checkHead(html, minBodyChars, requestedUrl);
  if (status >= 300 && status < 400) {
    return {
      ok: false,
      problems: [`HTTP ${status} redirect to ${location ?? "?"} — a sitemap must list the final URL`],
      title: "",
    };
  }
  return { ok: false, problems: [`HTTP ${status}`], title: "" };
}

/** A sitemap we got no addresses from: broken, unless a check or a limit page came instead. */
export function emptySitemapVerdict(status: number, text: string, mitigated: string | null): HeadVerdict {
  const page = pageVerdict(status, text, null, 0, undefined, mitigated);
  return page.notMeasured ? page : { ok: false, problems: [`HTTP ${status}, 0 URLs`], title: "" };
}

/** Fewer measured cases than this say nothing about the site. */
export const MIN_MEASURED_CASES = 3;

/** Why the run fails, or null. */
export function runProblem(cases: readonly HeadVerdict[], others: readonly HeadVerdict[]): string | null {
  const broken = [...cases, ...others].filter((v) => !v.ok && !v.notMeasured).length;
  if (broken) return `${broken} problem(s). Crawlers are being served broken pages.`;
  const measured = cases.filter((v) => !v.notMeasured).length;
  if (measured < MIN_MEASURED_CASES) {
    return `Only ${measured} case page(s) could be measured, ${MIN_MEASURED_CASES} are needed. This run says nothing about the site.`;
  }
  return null;
}

/** Every <loc> in a sitemap document. */
export function sitemapLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
}

/**
 * `n` distinct items, the same ones for the same seed. Seeded by the date so a
 * failure can be re-run against the same URLs, while each day still covers
 * different pages over time.
 */
export function sample<T>(items: readonly T[], n: number, seed: number): T[] {
  const pool = [...items];
  // Mixed first (murmur3's last step): the seeds of two days in a row differ in a few
  // bits only, and xorshift alone then starts with nearly the same items.
  let state = seed >>> 0;
  state = Math.imul(state ^ (state >>> 16), 0x85ebca6b);
  state = Math.imul(state ^ (state >>> 13), 0xc2b2ae35);
  state = (state ^ (state >>> 16)) >>> 0 || 1;
  const next = () => {
    // xorshift32: small, deterministic, good enough to spread a sample.
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
  const picked: T[] = [];
  while (picked.length < n && pool.length) {
    picked.push(pool.splice(Math.floor(next() * pool.length), 1)[0]);
  }
  return picked;
}

const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

// The record types whose pages must be indexable, each with the least visible
// body text a healthy page has. Materials are excluded on purpose: every
// document page is `noindex` until document indexability is decided, and is not
// in the sitemap.
//
// Calibrated on production, 2026-11-23, 12 random pages per type: the smallest
// healthy case was 3,769 chars, entity 2,141, court case 2,063 — and the
// outage's chrome-only page was 1,531. Cases get a wide margin; the registry
// pages are genuinely short, so theirs sits between the two. Body length is the
// backstop: the title, canonical, description and skeleton checks are what
// catch an outage first.
// Court cases left the sitemap on purpose (JawafdehiAPI #860), so none are sampled.
// The cases decide whether a run counts (MIN_MEASURED_CASES); the others are a small extra.
const SECTIONS = [
  { name: "case", minBodyChars: 2500, attempts: 2 },
  { name: "entity", minBodyChars: 1800, attempts: 1, most: 3 },
] as const;

/** Between two pages: a check should add no load. */
const PAUSE_MS = 20_000;
const RETRY_AFTER_MS = 60_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Fetched {
  status: number;
  text: string;
  location: string | null;
  mitigated: string | null;
  /** How the site's server made the page: "render", "timeout", "error", ... */
  edgeSsr: string | null;
}

async function fetchText(url: string, attempts = 2): Promise<Fetched> {
  const none = { location: null, mitigated: null, edgeSsr: null };
  let last: Fetched = { status: 0, text: "", ...none };
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": GOOGLEBOT },
        signal: AbortSignal.timeout(45_000),
        // Not followed: see pageVerdict.
        redirect: "manual",
      });
      last = {
        status: res.status,
        text: await res.text(),
        location: res.headers.get("location"),
        mitigated: res.headers.get("cf-mitigated"),
        edgeSsr: res.headers.get("x-edge-ssr"),
      };
      // A sitemap child can 503 on a cold API cache and answer on retry; a
      // crawler retries too. Only a persistent failure is a finding.
      if (res.status < 500) return last;
    } catch (err) {
      last = { status: 0, text: String(err), ...none };
    }
    if (i + 1 < attempts) await sleep(RETRY_AFTER_MS);
  }
  return last;
}

async function main(): Promise<number> {
  const base = (process.argv[2] || "https://jawafdehi.org").replace(/\/+$/, "");
  const perType = Number(process.argv[3] || 5);
  // "0", "-1" or "eight" would sample no pages: refused here, not after the run.
  if (!Number.isSafeInteger(perType) || perType < MIN_MEASURED_CASES) {
    console.error(`samples-per-type must be a whole number from ${MIN_MEASURED_CASES}, got ${JSON.stringify(process.argv[3])}`);
    return 2;
  }
  const today = new Date().toISOString().slice(0, 10);
  const seed = Number(today.replace(/-/g, ""));
  console.log(`Crawler-head check: ${base}, ${perType} per type, seed ${seed} (${today})\n`);

  const verdicts: Record<(typeof SECTIONS)[number]["name"], HeadVerdict[]> = { case: [], entity: [] };
  for (const { name: section, minBodyChars, attempts, ...rest } of SECTIONS) {
    const sm = await fetchText(`${base}/sitemap-${section}.xml`);
    const locs = sm.status === 200 ? sitemapLocs(sm.text) : [];
    if (!locs.length) {
      const verdict = emptySitemapVerdict(sm.status, sm.text, sm.mitigated);
      console.log(`${verdict.notMeasured ? "–" : "✗"} sitemap-${section}.xml: ${verdict.problems.join("; ")}`);
      verdicts[section].push(verdict);
      continue;
    }
    console.log(`sitemap-${section}.xml: ${locs.length} URLs`);
    for (const url of sample(locs, "most" in rest ? Math.min(perType, rest.most) : perType, seed)) {
      const page = await fetchText(url, attempts);
      const verdict = pageVerdict(page.status, page.text, page.location, minBodyChars, url, page.mitigated);
      verdicts[section].push(verdict);
      const made = !verdict.ok && !verdict.notMeasured && page.edgeSsr ? ` (X-Edge-SSR: ${page.edgeSsr})` : "";
      console.log(
        `  ${verdict.ok ? "✓" : verdict.notMeasured ? "–" : "✗"} ${url}${verdict.ok ? "" : `\n      ${verdict.problems.join("; ")}${made}`}`,
      );
      await sleep(PAUSE_MS);
    }
  }

  const all = [...verdicts.case, ...verdicts.entity];
  const problem = runProblem(verdicts.case, verdicts.entity);
  console.log(
    `\nGood: ${all.filter((v) => v.ok).length}, not measured: ${all.filter((v) => v.notMeasured).length}.` +
      ` ${problem ?? "Every page that could be measured is indexable."}`,
  );
  return problem ? 1 : 0;
}

// Bun sets import.meta.main for the entry module only, so importing this file
// from the tests does not start a crawl.
if ((import.meta as { main?: boolean }).main) {
  main().then((code) => process.exit(code));
}
