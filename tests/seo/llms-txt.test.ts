import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { isKnownRoute, isWorkerOwnedPath } from "../../src/data/route-patterns";

// llms.txt and llms-full.txt make promises to machines, and the promises rot
// silently: rename a route and the build stays green while the file goes on
// advertising a URL that 404s (the previous file pointed agents at the frozen
// portal.jawafdehi.org API for months). Every jawafdehi.org path either file
// mentions is checked here against the SAME route matcher the Worker uses to
// decide 200 vs 404. The api.jawafdehi.org links are not checked: this repo does
// not define those routes. (Idea from #391.)

const read = (file: string) => readFileSync(resolve(process.cwd(), "public", file), "utf8");

const LLMS = read("llms.txt");
const LLMS_FULL = read("llms-full.txt");
const ROBOTS = read("robots.txt");

const ORIGIN = "https://jawafdehi.org";

// Placeholders the files use, each replaced by a value that exercises the route.
const PLACEHOLDERS: Array<[RegExp, string]> = [
  [/\{prefix\}\/\{slug\}/g, "someprefix/some-entity"],
  [/\{court\}\/\{case_number\}/g, "okhaldhungadc/083-c4-0003"],
  [/\{source\}\/\{ident\}/g, "court_order/20260430.fdcbffb5"],
  [/\{slug\}/g, "some-slug"],
  [/\{query\}/g, "q"],
];

// Static files served from public/, not SPA routes.
const STATIC_FILES = new Set(["/llms.txt", "/llms-full.txt", "/robots.txt", "/sitemap.xml", "/lists/water/water-laws-jawafdehi.pdf", "/lists/evidence-for-lawmaking/evidence-for-lawmaking-jawafdehi.pdf"]);

function sitePaths(text: string): string[] {
  const urls = text.match(/https:\/\/jawafdehi\.org[^\s<>()[\]`,"|]*/g) ?? [];
  const paths = urls.map((url) => {
    let path = url.slice(ORIGIN.length).replace(/[.,:;]+$/, "");
    for (const [pattern, value] of PLACEHOLDERS) path = path.replace(pattern, value);
    return path.split("?")[0] || "/";
  });
  return [...new Set(paths)];
}

describe.each([
  ["llms.txt", LLMS],
  ["llms-full.txt", LLMS_FULL],
])("%s", (name, text) => {
  it("names site URLs to check, so the route test cannot pass by finding none", () => {
    expect(sitePaths(text).length).toBeGreaterThan(5);
  });

  it.each(sitePaths(text))("%s is served", (path) => {
    if (STATIC_FILES.has(path) || isWorkerOwnedPath(path)) return;
    expect(isKnownRoute(path), `${name} advertises ${path}, which no route serves`).toBe(true);
  });

  it("never points at the frozen portal API or a retired URL shape", () => {
    expect(text).not.toMatch(/portal\.jawafdehi\.org/);
    expect(text).not.toMatch(/jawafdehi\.org\/entities\b/);
    expect(text).not.toMatch(/jawafdehi\.org\/case\/\d+\b/);
  });

  it("states the real licence, never public domain", () => {
    expect(text).toContain("CC BY-NC 4.0");
    expect(text).not.toMatch(/\bCC0\b|(is|are) in the public domain/i);
  });
});

describe("llms.txt follows the llmstxt.org shape", () => {
  it("opens with one H1 and a blockquote summary", () => {
    const lines = LLMS.split("\n");
    expect(lines[0]).toMatch(/^# \S/);
    expect(LLMS.match(/^# /gm)).toHaveLength(1);
    expect(lines.find((l) => l.startsWith(">"))).toBeTruthy();
  });

  it("points at the full guide", () => {
    expect(LLMS).toContain(`${ORIGIN}/llms-full.txt`);
  });
});

// robots.txt carries the AI-crawler policy. These pin the lines that matter, so
// an edit that drops one fails here instead of in a crawler's log.
describe("robots.txt AI-crawler policy", () => {
  // Group the file: each User-agent run shares the rules that follow it.
  function rulesFor(agent: string): string[] {
    const groups = ROBOTS.split(/\n\s*\n/);
    for (const group of groups) {
      const lines = group.split("\n").filter((l) => l.trim() && !l.trim().startsWith("#"));
      const agents = lines
        .filter((l) => /^user-agent:/i.test(l))
        .map((l) => l.split(":")[1].trim().toLowerCase());
      if (agents.includes(agent.toLowerCase())) {
        return lines.filter((l) => !/^user-agent:/i.test(l)).map((l) => l.trim());
      }
    }
    return [];
  }

  it.each([
    "Googlebot",
    "Bingbot",
    "Applebot",
    "OAI-SearchBot",
    "ChatGPT-User",
    "Claude-SearchBot",
    "Claude-User",
    "PerplexityBot",
    "Perplexity-User",
    // Meta's media fetcher: blocking it breaks Facebook/Instagram publishing.
    "meta-externalagent",
  ])("allows %s", (agent) => {
    expect(rulesFor(agent)).toContain("Allow: /");
    expect(rulesFor(agent)).not.toContain("Disallow: /");
  });

  it.each([
    "GPTBot",
    "ClaudeBot",
    "CCBot",
    "Bytespider",
    "Amazonbot",
    "Google-Extended",
    "Applebot-Extended",
    "__usage_ai-training",
  ])("opts %s out", (agent) => {
    expect(rulesFor(agent)).toContain("Disallow: /");
  });

  it("signals search and AI answers yes, training no", () => {
    expect(rulesFor("*")).toContain("Content-Signal: search=yes, ai-input=yes, ai-train=no");
  });
});
