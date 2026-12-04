import { lazyChart } from "@/components/charts/lazy";
import type { DataLakeMetrics } from "@/types/jds";
import { bsYearRows } from "@/lib/data-quality";

export interface CourtYearTrendProps {
  ngm?: DataLakeMetrics;
}

/** Shared with CourtYearTrendChart so the placeholder and the chart match. */
export const COURT_TREND_HEIGHT = 200;

/**
 * Court-case volume over time — the one genuinely temporal series on the page,
 * so it gets the one area chart. A single accent series (fill = accent opacity
 * gradient, 2px line) over Bikram Sambat registration years in ascending order.
 * Ticks are bare BS years (the section heading names the calendar); the tooltip
 * spells it out and adds the Gregorian span. Renders nothing until ngm.by_year
 * is present.
 *
 * /data-quality is pre-rendered, so this file must not import recharts: the chart
 * (CourtYearTrendChart) loads after mount through `lazyChart` — NOT `lazy()` +
 * `<Suspense>`, see src/components/charts/lazy.tsx. The placeholder mirrors the
 * chart's own pre-mount output: nothing without data, else an empty box of the
 * chart's height.
 */
export const CourtYearTrend = lazyChart<CourtYearTrendProps>(
  () => import("./CourtYearTrendChart").then((m) => m.default),
  ({ ngm }) =>
    bsYearRows(ngm?.by_year).length ? (
      <div className="w-full" style={{ height: COURT_TREND_HEIGHT }} />
    ) : null,
);
