// SPDX-License-Identifier: Hippocratic-3.0
import { describe, expect, it } from "vitest";

import {
  bodyTextLength,
  checkHead,
  isCloudflareChallenge,
  emptySitemapVerdict,
  pageVerdict,
  runProblem,
  sample,
  sitemapLocs,
  tagAttributes,
} from "./crawler-head-check";
import { limitPage } from "../worker/limit-page";

const BODY = `<main><h1>नमुना सहकारी प्रकरण</h1><p>${"विवरण ".repeat(600)}</p></main>`;

function page(head: string, body = BODY): string {
  return `<!doctype html><html lang="ne"><head>${head}</head><body>${body}</body></html>`;
}

const GOOD_HEAD =
  '<title data-rh="true">नमुना सहकारी प्रकरण | Jawafdehi</title>' +
  '<meta data-rh="true" name="description" content="नमुना विवरण।"/>' +
  '<link data-rh="true" rel="canonical" href="https://jawafdehi.org/case/namuna/"/>';

describe("checkHead", () => {
  it("passes a page a crawler can index", () => {
    expect(checkHead(page(GOOD_HEAD))).toMatchObject({ ok: true, problems: [] });
  });

  it("fails the 2026-11-20 outage page on every count it got wrong", () => {
    // What every case page served for three days: helmet's empty title, no
    // description or canonical, CaseDetail's skeleton, and only chrome.
    const outage = page(
      '<title data-rh="true"></title>',
      '<nav>गृहपृष्ठ अभिलेख</nav><div aria-busy="true"><div class="animate-pulse"></div></div><footer>जवाफदेही</footer>',
    );
    const verdict = checkHead(outage);
    expect(verdict.ok).toBe(false);
    expect(verdict.problems).toEqual(
      expect.arrayContaining([
        "empty or missing <title>",
        "no rel=canonical",
        "empty or missing meta description",
        'loading skeleton (aria-busy="true") in the served HTML',
      ]),
    );
    expect(verdict.problems.some((p) => p.startsWith("body is"))).toBe(true);
  });

  it("does not count script contents as body text", () => {
    // The dehydrated query state is tens of KB of JSON in a <script>; it held
    // the whole case while the visible page was a skeleton.
    const json = `<script id="__REACT_QUERY_STATE__" type="application/json">${"x".repeat(50_000)}</script>`;
    expect(bodyTextLength(page(GOOD_HEAD, `<p>short</p>${json}`))).toBeLessThan(10);
  });

  it.each([
    ["attributes in the other order", '<link href="https://jawafdehi.org/case/n/" rel="canonical"><meta content="वि" name="description">'],
    ["single quotes", "<link rel='canonical' href='https://jawafdehi.org/case/n/'><meta name='description' content='वि'>"],
    ["unquoted values", "<link rel=canonical href=https://jawafdehi.org/case/n/><meta name=description content=वि>"],
    ["a multi-token rel and upper case", '<LINK REL="alternate Canonical" HREF="https://jawafdehi.org/case/n/"><META NAME="Description" CONTENT="वि">'],
  ])("accepts valid markup a crawler accepts: %s", (_, head) => {
    // A false outage on a healthy page would teach everyone to ignore this check.
    const verdict = checkHead(page(`<title>नमुना</title>${head}`));
    expect(verdict.problems).toEqual([]);
  });

  it("still rejects a description that is only whitespace", () => {
    const head = GOOD_HEAD.replace('content="नमुना विवरण।"', 'content="   "');
    expect(checkHead(page(head)).problems).toContain("empty or missing meta description");
  });

  it("rejects a canonical that is not an absolute URL", () => {
    const relative = GOOD_HEAD.replace("https://jawafdehi.org/case/namuna/", "/case/namuna/");
    expect(checkHead(page(relative)).problems).toContain("no rel=canonical");
  });
});

describe("sitemapLocs", () => {
  it("reads every <loc>", () => {
    const xml =
      '<urlset><url><loc>https://jawafdehi.org/case/a/</loc></url>' +
      "<url><loc>\n  https://jawafdehi.org/case/b/  \n</loc></url></urlset>";
    expect(sitemapLocs(xml)).toEqual(["https://jawafdehi.org/case/a/", "https://jawafdehi.org/case/b/"]);
  });
});

describe("sample", () => {
  const items = Array.from({ length: 100 }, (_, i) => i);

  it("picks the same items for the same seed, so a failure can be re-run", () => {
    expect(sample(items, 8, 20261123)).toEqual(sample(items, 8, 20261123));
  });

  it("picks distinct items, and different ones for a different day", () => {
    const a = sample(items, 8, 20261123);
    expect(new Set(a).size).toBe(8);
    expect(sample(items, 8, 20261124)).not.toEqual(a);
  });

  it("starts with other items on every day of a month", () => {
    const many = Array.from({ length: 3269 }, (_, i) => i);
    const first = Array.from({ length: 31 }, (_, day) => sample(many, 1, 20261201 + day)[0]);
    expect(new Set(first).size).toBeGreaterThan(28);
  });

  it("never asks for more than there is", () => {
    expect(sample([1, 2, 3], 8, 1).sort()).toEqual([1, 2, 3]);
  });
});


describe("tagAttributes", () => {
  it("reads every tag of a kind, attributes in any order and quoting", () => {
    expect(tagAttributes(`<link rel="a" href='b'><link href=c rel=d>`, "link")).toEqual([
      { rel: "a", href: "b" },
      { href: "c", rel: "d" },
    ]);
  });
});

describe("pageVerdict", () => {
  it("does not follow a redirect — a sitemap must list the final URL", () => {
    // Following it would let the page that answered (a homepage, a fallback)
    // pass for the record that did not.
    const v = pageVerdict(301, "", "https://jawafdehi.org/", 1800);
    expect(v.ok).toBe(false);
    expect(v.problems[0]).toContain("redirect to https://jawafdehi.org/");
  });

  it("reports any other non-200 as itself", () => {
    expect(pageVerdict(410, "", null, 1800).problems).toEqual(["HTTP 410"]);
  });

  it("judges a 200 by its head", () => {
    expect(pageVerdict(200, page(GOOD_HEAD), null, 1800).ok).toBe(true);
  });
});

describe("the canonical must name the page itself", () => {
  const url = "https://jawafdehi.org/case/namuna/";

  it("passes a page whose canonical is its own URL (trailing slash either way)", () => {
    expect(checkHead(page(GOOD_HEAD), 2500, url).ok).toBe(true);
    expect(checkHead(page(GOOD_HEAD), 2500, "https://jawafdehi.org/case/namuna").ok).toBe(true);
  });

  it("fails the 2026-11-24 homepage-under-a-case-URL page", () => {
    // Title, description, canonical and a long body: every other check passes.
    const homepage =
      '<title data-rh="true">जवाफदेही | Jawafdehi</title>' +
      '<meta data-rh="true" name="description" content="नेपालको खुला अभिलेख।"/>' +
      '<link data-rh="true" rel="canonical" href="https://jawafdehi.org/"/>';
    const verdict = checkHead(page(homepage), 2500, url);
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join(" ")).toContain("not this page");
  });

  it("is passed the requested URL by pageVerdict", () => {
    const homepage = GOOD_HEAD.replace("https://jawafdehi.org/case/namuna/", "https://jawafdehi.org/");
    expect(pageVerdict(200, page(homepage), null, 2500, url).ok).toBe(false);
  });
});

describe("a check or a limit page is not a measurement", () => {
  const url = "https://jawafdehi.org/case/namuna/";
  const challenge =
    "<!DOCTYPE html><html><head><title>Just a moment...</title></head>" +
    '<body><script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1"></script></body></html>';

  it("knows Cloudflare's own check, by its page or its header", () => {
    expect(isCloudflareChallenge(challenge)).toBe(true);
    expect(isCloudflareChallenge(page(GOOD_HEAD))).toBe(false);
    for (const status of [200, 403, 503]) {
      expect(pageVerdict(status, challenge, null, 2500, url)).toMatchObject({ ok: false, notMeasured: true });
    }
    expect(pageVerdict(403, "", null, 2500, url, "challenge").notMeasured).toBe(true);
  });

  it.each([
    ["check", null, 403],
    ["check", 60, 429],
    ["stop", 60, 429],
  ] as const)("knows the site's own page: %s, %s", async (screen, retryAfter, status) => {
    const res = limitPage({ screen, siteKey: "key", signIn: true, retryAfter, next: "/case/namuna/", first: retryAfter === null });
    expect(res.status).toBe(status);
    expect(pageVerdict(res.status, await res.text(), null, 2500, url)).toMatchObject({ ok: false, notMeasured: true });
  });

  it("treats a sitemap the same way", async () => {
    const check = limitPage({ screen: "check", siteKey: "key", signIn: true, retryAfter: null, next: "/", first: true });
    expect(emptySitemapVerdict(check.status, await check.text(), null).notMeasured).toBe(true);
    expect(emptySitemapVerdict(403, "", "challenge").notMeasured).toBe(true);
    for (const [status, text] of [[503, ""], [404, "Not Found"], [200, "<urlset></urlset>"]] as const) {
      expect(emptySitemapVerdict(status, text, null)).toEqual({ ok: false, problems: [`HTTP ${status}, 0 URLs`], title: "" });
    }
  });

  it("calls everything else that is not the page broken", () => {
    const broken = [
      pageVerdict(403, "Forbidden", null, 2500, url),
      pageVerdict(429, "", null, 2500, url),
      pageVerdict(503, "Please try again later.", null, 2500, url),
      pageVerdict(0, "TimeoutError", null, 2500, url),
      // A blank page stays a blank page, whatever it mentions.
      pageVerdict(200, page("", "challenges.cloudflare.com"), null, 2500, url),
    ];
    for (const verdict of broken) expect([verdict.ok, verdict.notMeasured]).toEqual([false, undefined]);
  });
});

describe("runProblem", () => {
  const good = { ok: true, problems: [], title: "x" };
  const broken = { ok: false, problems: ["HTTP 503"], title: "" };
  const unmeasured = { ok: false, notMeasured: true, problems: [], title: "" } as const;

  it("passes when enough cases were measured and none is broken", () => {
    expect(runProblem([good, good, good, unmeasured], [unmeasured])).toBeNull();
  });

  it("fails on one broken page, of either kind", () => {
    expect(runProblem([good, good, good, broken], [])).toContain("1 problem");
    expect(runProblem([good, good, good], [broken])).toContain("1 problem");
  });

  it("fails when it could hardly measure a case, and does not call that broken", () => {
    const problem = runProblem([good, good, unmeasured], [good]);
    expect(problem).toContain("Only 2 case page(s) could be measured");
    expect(problem).not.toContain("broken");
    expect(runProblem([], [])).not.toBeNull();
  });
});
