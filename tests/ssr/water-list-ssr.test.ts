// SPDX-License-Identifier: Hippocratic-3.0
// @vitest-environment node
//
// /lists/water/ is rendered at the edge from a data file, with no API call: the
// whole table, with every Jawafdehi URL printed in full, must be in the HTML so
// a reader or an AI assistant fetching the page without JavaScript sees it all.
import { describe, expect, it, vi } from "vitest";

import water from "../../src/data/lists/water.json";

// The page is a lazy route: run the Worker's renderToReadableStream path, as
// courtcase-page-ssr.test.ts does, so the HTML is what a crawler gets.
vi.mock("react-dom/server", async () => vi.importActual("react-dom/server.browser"));

const { render } = await import("../../src/entry-server");

describe("/lists/water/ server render", () => {
  it("renders every row with its full Jawafdehi URL, the summary and the limitations", async () => {
    const { html, helmetContext, prefetch } = await render("/lists/water/", undefined, { edge: true });

    expect(prefetch.failed).toEqual([]);
    expect(helmetContext.helmet?.title?.toString()).toContain("Water-related bills");
    const rows = water.sections.flatMap((s) => s.rows);
    expect(rows.length).toBeGreaterThan(110);
    expect((html.match(/<tr>/g) ?? []).length).toBeGreaterThanOrEqual(rows.length + water.summary.length);
    for (const url of new Set(rows.flatMap((r) => r.jawafdehi))) {
      expect(html, url).toContain(`>${url}</a>`);
    }
    expect(html).toContain("Lapsed when the House was dissolved");
    expect(html).toContain("Limitations");
    expect(html).toContain(water.pdf);
  });
});
