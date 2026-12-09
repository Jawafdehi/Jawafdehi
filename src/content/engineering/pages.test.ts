import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { SITE_ROUTES } from "@/data/site-routes";

import { hasEngineeringBody } from "./bodies";
import { ENGINEERING_PAGES, getEngineeringPage, pickLocale } from "./pages";

const ROUTES_TSX = readFileSync(resolve(process.cwd(), "src/routes.tsx"), "utf8");

// Adding a page to the registry is not enough on its own: it also needs a route
// and a SITE_ROUTES row, or the sidebar and footer link to a 404.
describe("the Engineering registry", () => {
  it.each(ENGINEERING_PAGES.map((p) => [p.path, p]))("%s is routed to its own slug", (path, page) => {
    expect(SITE_ROUTES.map((r) => r.path)).toContain(path);
    expect(ROUTES_TSX).toContain(`"${path}": <EngineeringPage slug="${page.slug}" />`);
  });

  it("has unique slugs and paths under /engineering", () => {
    expect(new Set(ENGINEERING_PAGES.map((p) => p.slug)).size).toBe(ENGINEERING_PAGES.length);
    expect(new Set(ENGINEERING_PAGES.map((p) => p.path)).size).toBe(ENGINEERING_PAGES.length);
    for (const p of ENGINEERING_PAGES) expect(p.path).toMatch(/^\/engineering(\/[a-z0-9-]+)?$/);
  });

  it("gives every page an English article, <slug>.md", () => {
    for (const p of ENGINEERING_PAGES) expect(hasEngineeringBody(p.slug, "en")).toBe(true);
  });

  it("picks the Nepali title, and falls back to English for a missing translation", () => {
    const page = getEngineeringPage("overview");
    expect(pickLocale(page.title, "ne")).toBe(page.title.ne);
    expect(pickLocale({ en: "x" }, "ne")).toBe("x");
  });
});
