import { lazyChart } from "@/components/charts/lazy";
import { breakdownBarHeight } from "@/lib/data-quality";

export interface BreakdownItem {
  label: string;
  count: number;
}

export interface BreakdownBarProps {
  items: BreakdownItem[];
  /** Series name shown in the hover tooltip (e.g. "Entities", "Materials"). */
  tooltipLabel: string;
  labelWidth?: number;
  /**
   * Optional per-item drill-down link. When it returns a URL for an item, that
   * bar becomes clickable and navigates there; rows with no URL stay static.
   * Click is a progressive enhancement — callers keep an accessible text link
   * (or the page search) as the real path to the same data.
   */
  hrefFor?: (item: BreakdownItem) => string | undefined;
}

/**
 * A horizontal magnitude bar: one accent hue (bar length is the whole encoding),
 * category labels down the left, counts in the register mono at each bar end.
 * Shared by the entity-type and materials-by-source breakdowns so both read as
 * one chart family.
 *
 * /data-quality is pre-rendered, so this file must not import recharts: the chart
 * (BreakdownBarChart) loads after mount through `lazyChart` — NOT `lazy()` +
 * `<Suspense>`, see src/components/charts/lazy.tsx. Until then, and in the
 * pre-rendered HTML, it is an empty box of the chart's exact height, which is
 * what the chart itself rendered before mount.
 */
export const BreakdownBar = lazyChart<BreakdownBarProps>(
  () => import("./BreakdownBarChart").then((m) => m.default),
  ({ items }) => <div className="w-full" style={{ height: breakdownBarHeight(items.length) }} />,
);
