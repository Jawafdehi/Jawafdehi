// SPDX-License-Identifier: Hippocratic-3.0
// @vitest-environment node
//
// /lists/evidence-for-lawmaking/ is rendered at the edge from a data file, with
// no API call: the whole white paper, both annex tables and the audit chart must
// be in the HTML, so a reader or an AI assistant without JavaScript gets it all.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

import paper from "../../src/data/lists/evidence-for-lawmaking.json";

vi.mock("react-dom/server", async () => vi.importActual("react-dom/server.browser"));

const { render } = await import("../../src/entry-server");

describe("/lists/evidence-for-lawmaking/ server render", () => {
  it("renders every section, both annex tables, the chart and the PDF link", async () => {
    const { html, helmetContext, prefetch } = await render("/lists/evidence-for-lawmaking/", undefined, { edge: true });

    expect(prefetch.failed).toEqual([]);
    expect(helmetContext.helmet?.title?.toString()).toContain("Evidence for lawmaking");
    for (const id of ["summary", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "annex-a", "annex-b", "annex-c"]) {
      expect(html, id).toContain(`id="${id}"`);
    }
    for (const r of paper.records) expect(html).toContain(r.record);
    for (const s of paper.sources) expect(html).toContain(s.documents.toLocaleString("en-US"));
    for (const b of paper.irregularity.rows) expect(html).toContain(`${b.pct.toFixed(2)}%`);
    expect(html).toContain("Public records only");
    expect(html).toContain(paper.pdf);
  });

  it("keeps its numbers consistent with the totals it quotes", () => {
    expect(paper.sources.reduce((n, s) => n + s.documents, 0)).toBe(paper.totals.documents);
  });

  it("ships the PDF it links to", () => {
    expect(existsSync(resolve(process.cwd(), "public", paper.pdf.slice(1)))).toBe(true);
  });
});
