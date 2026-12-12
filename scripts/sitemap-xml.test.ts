// SPDX-License-Identifier: Hippocratic-3.0
import { describe, expect, it } from "vitest";

import type { StaticSiteRoute } from "../src/data/site-routes";
import { PRE_RENDERED_STATIC_ROUTES } from "../src/data/site-routes";
import type { WhatsNewEntry } from "../src/data/whats-new";
import type { ArticleListItem } from "./cms-types";
import {
  KEY_PAGES,
  articleLastmod,
  hubUrls,
  newsUrls,
  sitePageUrls,
  urlsetXml,
  xmlEscape,
} from "./sitemap-xml";

const route = (path: string, extra: Partial<StaticSiteRoute> = {}): StaticSiteRoute => ({
  path,
  titleKey: "t",
  descriptionKey: "d",
  keywords: [],
  icon: "Info",
  sitemapTitle: path,
  ...extra,
});

// Table order, as in site-routes.ts: the key pages are NOT at the top there.
const ROUTES = [
  route("/"),
  route("/search"),
  route("/faq"),
  route("/donate"),
  route("/donate/success", { excludeFromSitemap: true }),
  route("/about"),
  route("/data-quality"),
  route("/privacy"),
];

const article = (
  slug: string,
  date: string,
  extra: { category?: ArticleListItem["category"]; meta?: Record<string, unknown> } = {},
): ArticleListItem => ({
  id: slug.length,
  meta: { slug, first_published_at: `${date}T05:00:00+05:45`, ...extra.meta },
  title: slug,
  category: extra.category ?? "UPDATE",
  date,
  excerpt: "",
  thumbnail: null,
});

const post = (id: string, date: string): WhatsNewEntry =>
  ({ id, date, tags: [], title: { en: id, ne: id }, body: { en: "", ne: "" } }) as unknown as WhatsNewEntry;

describe("sitePageUrls", () => {
  it("lists the key pages first, in order, at 1.0; then the other pages at 0.5 in table order", () => {
    expect(sitePageUrls(ROUTES)).toEqual([
      { path: "/", priority: "1.0" },
      { path: "/search/?type=case", priority: "1.0" },
      { path: "/data-quality/", priority: "1.0" },
      { path: "/about/", priority: "1.0" },
      { path: "/faq/", priority: "1.0" },
      { path: "/search/", priority: "0.5" },
      { path: "/donate/", priority: "0.5" },
      { path: "/privacy/", priority: "0.5" },
    ]);
  });

  it("leaves out a key page that is not a pre-rendered sitemap route (a client-only shell has no canonical)", () => {
    const paths = sitePageUrls(ROUTES.filter((r) => r.path !== "/data-quality")).map((u) => u.path);
    expect(paths).not.toContain("/data-quality/");
    expect(paths.slice(0, 4)).toEqual(["/", "/search/?type=case", "/about/", "/faq/"]);
  });

  it("never lists excluded routes or /cases/ (it 301s to the case listing)", () => {
    const paths = sitePageUrls(ROUTES).map((u) => u.path);
    expect(paths).not.toContain("/donate/success/");
    expect(sitePageUrls().map((u) => u.path)).not.toContain("/cases/");
  });

  it("lists every key page that the real route table has, each once", () => {
    const urls = sitePageUrls();
    const paths = urls.map((u) => u.path);
    expect(new Set(paths).size).toBe(paths.length);
    const keys = KEY_PAGES.filter(
      (p) => p.includes("?") || PRE_RENDERED_STATIC_ROUTES.some((r) => `${r.path}/`.replace("//", "/") === p),
    );
    expect(urls.filter((u) => u.priority === "1.0").map((u) => u.path)).toEqual(keys);
    // Every pre-rendered page in its slashed form: the slashless one 307s.
    expect(paths.every((p) => p === "/" || p.endsWith("/") || p.includes("/?"))).toBe(true);
  });
});

describe("newsUrls", () => {
  it("merges CMS articles and product posts newest first, at 0.9, each at its canonical URL", () => {
    const urls = newsUrls(
      [
        article("sunil-paudel-overall-cases", "2026-10-07"),
        article("why-we-redact", "2026-09-01", { category: "BLOG" }),
      ],
      [post("likhit-0-2-0", "2026-10-18"), post("mcp-launch", "2026-08-29")],
    );
    expect(urls).toEqual([
      { path: "/updates/product/likhit-0-2-0/", priority: "0.9", lastmod: "2026-10-18" },
      { path: "/updates/sunil-paudel-overall-cases", priority: "0.9", lastmod: "2026-10-07" },
      { path: "/blog/why-we-redact", priority: "0.9", lastmod: "2026-09-01" },
      { path: "/updates/product/mcp-launch/", priority: "0.9", lastmod: "2026-08-29" },
    ]);
  });

  it("skips an article without a slug", () => {
    expect(newsUrls([article("", "2026-10-07")], [])).toEqual([]);
  });
});

describe("articleLastmod", () => {
  it("prefers the last publish when the CMS list gives one", () => {
    expect(
      articleLastmod(article("a", "2026-10-07", { meta: { last_published_at: "2026-11-02T10:00:00+05:45" } })),
    ).toBe("2026-11-02");
  });

  it("falls back to the article's date, then its first publish", () => {
    expect(articleLastmod(article("a", "2026-10-07"))).toBe("2026-10-07");
    expect(
      articleLastmod({ date: "", meta: { slug: "a", first_published_at: "2026-10-08T05:14:55+05:45" } }),
    ).toBe("2026-10-08");
  });
});

describe("urlsetXml", () => {
  it("writes loc, lastmod and priority, escaping the query string", () => {
    const xml = urlsetXml([
      { path: "/search/?type=case&page=2", priority: "1.0" },
      { path: "/updates/a", priority: "0.9", lastmod: "2026-10-07" },
    ]);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain(
      "  <url>\n    <loc>https://jawafdehi.org/search/?type=case&amp;page=2</loc>\n    <priority>1.0</priority>\n  </url>",
    );
    expect(xml).toContain(
      "  <url>\n    <loc>https://jawafdehi.org/updates/a</loc>\n    <lastmod>2026-10-07</lastmod>\n    <priority>0.9</priority>\n  </url>",
    );
    expect(xml).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/);
  });

  it("escapes every XML special character", () => {
    expect(xmlEscape(`a&b<c>d"e'f`)).toBe("a&amp;b&lt;c&gt;d&quot;e&apos;f");
  });
});

describe("hubUrls", () => {
  it("lists /browse/, the district map and each hub's first page at its canonical URL, at 0.7", () => {
    expect(
      hubUrls([
        { kind: "office", id: "land-revenue" },
        { kind: "district", id: "kathmandu" },
      ]),
    ).toEqual([
      { path: "/browse/", priority: "0.7" },
      { path: "/browse/district/", priority: "0.7" },
      { path: "/browse/office/land-revenue/", priority: "0.7" },
      { path: "/browse/district/kathmandu/", priority: "0.7" },
    ]);
  });

  it("lists nothing when there are no hubs", () => {
    expect(hubUrls([])).toEqual([]);
  });
});
