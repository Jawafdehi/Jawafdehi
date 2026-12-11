import { describe, expect, it } from "vitest";

import { anchorHrefs, caseSlug, coverage, crawl, followable, sameOrigin, sitemapCaseSlugs, sitemapLocs } from "./crawl-depth-check";

const O = "https://preview.example";

describe("anchorHrefs", () => {
  it("reads every quoting style and decodes &amp;", () => {
    const html = `<a href="/case/a/">a</a><a class="x" href='/search/?type=case&amp;page=2'>2</a><a href=/case/b>b</a><link href="/x.css">`;
    expect(anchorHrefs(html)).toEqual(["/case/a/", "/search/?type=case&page=2", "/case/b"]);
  });
});

describe("sameOrigin", () => {
  it("resolves relative links, drops fragments, refuses other hosts and schemes", () => {
    expect(sameOrigin("/case/a/#top", `${O}/`, O)).toBe(`${O}/case/a/`);
    expect(sameOrigin("https://x.com/jawafdehi", `${O}/`, O)).toBeNull();
    expect(sameOrigin("mailto:a@b.c", `${O}/`, O)).toBeNull();
  });
});

describe("caseSlug / followable", () => {
  it("knows a case page with or without the slash", () => {
    expect(caseSlug(`${O}/case/giribandhu-tea-estate-land-swap/`)).toBe("giribandhu-tea-estate-land-swap");
    expect(caseSlug(`${O}/case/x`)).toBe("x");
    expect(caseSlug(`${O}/case/x/og-card.jpg`)).toBeNull();
  });

  it.each([
    ["/", true],
    ["/new-cases/", true],
    ["/case/x/", true],
    ["/entity/location/district/jhapa-np0104/", true],
    ["/entity/location/district/jhapa-np0104/?page=3", true],
    ["/entity/x/y/?utm_source=z", false],
    ["/search/?type=case&page=4", true],
    ["/search/?type=case&q=x", false],
    ["/search/?type=entity", false],
    ["/about/", false],
    ["/material/court_order/x", false],
  ])("%s → %s", (path, expected) => {
    expect(followable(`${O}${path}`)).toBe(expected);
  });
});

describe("sitemapLocs", () => {
  it("reads every loc", () => {
    expect(sitemapLocs("<urlset><url><loc>https://jawafdehi.org/case/a/</loc></url><url><loc> https://jawafdehi.org/case/b/ </loc></url></urlset>")).toEqual([
      "https://jawafdehi.org/case/a/",
      "https://jawafdehi.org/case/b/",
    ]);
  });
});

describe("sitemapCaseSlugs", () => {
  it("reads case slugs only, so an HTML fallback or an index yields none", () => {
    expect(sitemapCaseSlugs("<loc>https://jawafdehi.org/case/a/</loc><loc>https://jawafdehi.org/case/a</loc>")).toEqual(["a"]);
    expect(sitemapCaseSlugs("<!doctype html><html></html>")).toEqual([]);
    expect(sitemapCaseSlugs("<sitemapindex><sitemap><loc>https://jawafdehi.org/sitemap-case.xml</loc></sitemap></sitemapindex>")).toEqual([]);
  });
});

describe("crawl", () => {
  const site: Record<string, string> = {
    [`${O}/`]: `<a href="/new-cases/">new</a><a href="/about/">about</a><a href="https://x.com/">x</a>`,
    [`${O}/new-cases/`]: `<a href="/case/a/">a</a>`,
    [`${O}/case/a/`]: `<a href="/case/b">b</a><a href="/entity/location/district/jhapa-np0104/">jhapa</a>`,
    [`${O}/entity/location/district/jhapa-np0104/`]: `<a href="/case/c/">c</a><a href="?page=2">2</a>`,
    [`${O}/entity/location/district/jhapa-np0104/?page=2`]: `<a href="/case/d/">d</a>`,
    [`${O}/case/b/`]: `<a href="/case/e/">e</a>`,
  };

  it("walks plain links breadth first, counting clicks, following only useful pages", async () => {
    const fetched: string[] = [];
    const result = await crawl(`${O}/`, 4, async (url) => {
      fetched.push(url);
      return site[url] ?? null;
    }, 2);
    expect(Object.fromEntries(result.caseDepth)).toEqual({ a: 2, b: 3, c: 4, e: 4 });
    expect(fetched).not.toContain(`${O}/about/`);
    expect(result.failed).toEqual([]);

    const cov = coverage(["a", "b", "c", "d", "e"], result.caseDepth, 3);
    expect(cov).toMatchObject({ reached: 2, total: 5, missed: ["c", "d", "e"] });
    expect(cov.share).toBeCloseTo(0.4);
  });
});
