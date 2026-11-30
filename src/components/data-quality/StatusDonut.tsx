import { lazyChart } from "@/components/charts/lazy";
import { formatCount } from "@/utils/number";

import type { StatusDonutRingProps } from "./StatusDonutRing";

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

// /data-quality is pre-rendered, so this file must not import recharts: only the
// ring is chart code, and it loads after mount. `lazyChart`, NOT `lazy()` +
// `<Suspense>` — see src/components/charts/lazy.tsx for why. The placeholder is
// nothing because the box around it (below) already holds the ring's size.
const StatusDonutRing = lazyChart<StatusDonutRingProps>(
  () => import("./StatusDonutRing").then((m) => m.default),
  () => null,
);

/**
 * A compact status donut. Real data can be heavily skewed (most cases sit in a
 * single status), so the legend carries exact counts + shares — the ring is the
 * glance, the legend is the read.
 *
 * The centre figure and the legend are server-rendered text; only the ring
 * (StatusDonutRing) is drawn on the client, into the same fixed 200px box.
 */
export function StatusDonut({
  segments,
  centerValue,
  centerLabel,
}: {
  segments: DonutSegment[];
  centerValue: string;
  centerLabel: string;
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const data = segments.filter((s) => s.value > 0);

  const ariaLabel = `${centerLabel}: ${centerValue}. ${data
    .map((s) => `${s.label} ${formatCount(s.value)}`)
    .join(", ")}`;

  return (
    <div>
      <div
        className="relative mx-auto h-[200px] w-full max-w-[240px]"
        role="img"
        aria-label={ariaLabel}
      >
        <StatusDonutRing data={data} />
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-medium tabular-nums text-primary">
            {centerValue}
          </span>
          <span className="text-sm text-muted-foreground">{centerLabel}</span>
        </div>
      </div>

      <ul className="mt-4 space-y-1.5">
        {segments.map((s) => {
          const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
          return (
            <li key={s.key} className="flex items-center gap-2 text-base">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: s.color }}
                aria-hidden="true"
              />
              <span className="text-muted-foreground">{s.label}</span>
              <span className="ml-auto font-medium tabular-nums text-primary">
                {formatCount(s.value)}
              </span>
              <span className="w-10 text-right tabular-nums text-muted-foreground">
                {pct}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
