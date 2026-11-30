import { useTranslation } from "react-i18next";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { useMounted } from "@/hooks/useMounted";
import { bsYearRows, bsYearWithAd } from "@/lib/data-quality";
import { formatCount } from "@/utils/number";

import { COURT_TREND_HEIGHT, type CourtYearTrendProps } from "./CourtYearTrend";

/** Compact axis ticks: 140000 -> "140k", 1500000 -> "1.5M". */
function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

/**
 * The recharts half of CourtYearTrend. Loaded through `lazyChart` from
 * CourtYearTrend.tsx, so recharts stays out of /data-quality's initial payload;
 * import CourtYearTrend, not this.
 */
export default function CourtYearTrendChart({ ngm }: CourtYearTrendProps) {
  const { t } = useTranslation();
  const mounted = useMounted();
  const byYear = bsYearRows(ngm?.by_year);
  const height = COURT_TREND_HEIGHT;

  if (!byYear.length) return null;

  const data = [...byYear].sort((a, b) => a.bs_year - b.bs_year);

  if (!mounted) {
    return <div className="w-full" style={{ height }} />;
  }

  const ariaLabel = `${t("dataQuality.courtCases.trendTooltip", "Court cases")}: ${data
    .map((d) => `${bsYearWithAd(d.bs_year, t)} ${formatCount(d.count)}`)
    .join(", ")}`;

  return (
    <div className="w-full" style={{ height }} role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
          <defs>
            <linearGradient id="courtTrendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--accent))" stopOpacity={0.28} />
              <stop offset="100%" stopColor="hsl(var(--accent))" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.5} />
          <XAxis
            dataKey="bs_year"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
          />
          <YAxis
            width={40}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
            tickFormatter={formatCompact}
          />
          <Tooltip
            formatter={(v: number) => [
              formatCount(v),
              t("dataQuality.courtCases.trendTooltip", "Court cases"),
            ]}
            labelFormatter={(label) => bsYearWithAd(Number(label), t)}
            contentStyle={{
              borderRadius: 8,
              border: "1px solid hsl(var(--border))",
              fontSize: 13,
            }}
          />
          <Area
            type="monotone"
            dataKey="count"
            stroke="hsl(var(--accent))"
            strokeWidth={2}
            fill="url(#courtTrendFill)"
            isAnimationActive={false}
            dot={{ r: 3, fill: "hsl(var(--accent))", strokeWidth: 0 }}
            activeDot={{ r: 5 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
