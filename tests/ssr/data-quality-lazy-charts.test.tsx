// SPDX-License-Identifier: Hippocratic-3.0
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

import { BreakdownBar } from "@/components/data-quality/BreakdownBar";
import { breakdownBarHeight } from "@/lib/data-quality";
import { CourtYearTrend } from "@/components/data-quality/CourtYearTrend";
import { StatusDonut } from "@/components/data-quality/StatusDonut";
import type { DataLakeMetrics } from "@/types/jds";

/**
 * /data-quality is pre-rendered, so src/pages/DataQuality.tsx is an EAGER import
 * (tests/ssr/prerendered-routes-eager.test.ts) and everything it statically
 * imports lands in every visitor's initial payload. Making it eager while its
 * charts still imported recharts directly measured 778.5 KB gzip against a
 * 675.8 KB budget. Its charts therefore load through `lazyChart`, and this pins
 * both halves: recharts is not in the page's static import graph, and the
 * server renders each chart as a box of the chart's own size (no layout shift
 * when the SVG arrives) while the text around it is still pre-rendered.
 */

const ROOT = resolve(__dirname, "../..");
// Static `import … from` / `export … from` / bare `import "…"`. A dynamic
// `import("…")` does not match, which is the point: it is what defers bytes.
const SPECIFIER =
  /^\s*(import|export)\s+(type\s+)?[^'"]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm;

function resolveLocal(fromFile: string, spec: string): string | null {
  const base = spec.startsWith("@/")
    ? resolve(ROOT, "src", spec.slice(2))
    : resolve(dirname(fromFile), spec);
  for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

/** Every static, non-type-only import chain from `entry` that reaches `pkg`. */
function staticPathsTo(entry: string, pkg: string): string[] {
  const seen = new Set<string>();
  const hits: string[] = [];
  const queue = [resolve(ROOT, entry)];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, "utf-8");
    for (const m of source.matchAll(SPECIFIER)) {
      if (m[2]) continue; // `import type` is erased
      const spec = m[3] ?? m[4];
      if (spec === pkg || spec.startsWith(`${pkg}/`)) {
        hits.push(relative(ROOT, file));
      } else if (spec.startsWith(".") || spec.startsWith("@/")) {
        const next = resolveLocal(file, spec);
        if (next && /\.(ts|tsx)$/.test(next)) queue.push(next);
      }
    }
  }
  return hits;
}

describe("/data-quality's static import graph", () => {
  it("does not reach recharts", () => {
    expect(staticPathsTo("src/pages/DataQuality.tsx", "recharts")).toEqual([]);
  });

  it("would catch it if it did (positive control)", () => {
    expect(staticPathsTo("src/components/data-quality/BreakdownBarChart.tsx", "recharts")).toEqual([
      "src/components/data-quality/BreakdownBarChart.tsx",
    ]);
  });
});

function ssr(node: ReactElement): string {
  return renderToString(<MemoryRouter>{node}</MemoryRouter>);
}

function expectNoChartOrFailedBoundary(html: string) {
  expect(html).not.toContain("recharts-");
  expect(html).not.toContain("<svg");
  expect(html, "a failed Suspense boundary reached the pre-rendered HTML").not.toContain("<!--$!-->");
}

describe("the data-quality charts on the server", () => {
  it("BreakdownBar renders an empty box of the chart's height", () => {
    const items = [
      { label: "राम बहादुर थापा", count: 12 },
      { label: "Sita Sharma", count: 7 },
      { label: "Hari Prasad", count: 3 },
    ];
    const html = ssr(<BreakdownBar items={items} tooltipLabel="Entities" />);
    expect(breakdownBarHeight(3)).toBe(156);
    expect(html).toBe('<div class="w-full" style="height:156px"></div>');
    expectNoChartOrFailedBoundary(html);
  });

  it("CourtYearTrend renders nothing without data, and a 200px box with it", () => {
    expect(ssr(<CourtYearTrend />)).toBe("");
    const ngm = {
      by_year: [
        { bs_year: 2080, count: 120 },
        { bs_year: 2081, count: 340 },
      ],
    } as DataLakeMetrics;
    const html = ssr(<CourtYearTrend ngm={ngm} />);
    expect(html).toBe('<div class="w-full" style="height:200px"></div>');
    expectNoChartOrFailedBoundary(html);
  });

  it("StatusDonut pre-renders its centre figure and legend, and only the ring waits", () => {
    const html = ssr(
      <StatusDonut
        centerValue="3,404"
        centerLabel="Cases"
        segments={[
          { key: "inv", label: "Under investigation", value: 2891, color: "red" },
          { key: "rev", label: "In review", value: 512, color: "blue" },
          { key: "closed", label: "Closed", value: 1, color: "green" },
        ]}
      />,
    );
    expect(html).toContain("h-[200px]");
    expect(html).toContain("3,404");
    expect(html).toContain("Under investigation");
    expect(html).toContain("2,891");
    expect(html).toMatch(/85(<!-- -->)?%/);
    expectNoChartOrFailedBoundary(html);
  });
});
