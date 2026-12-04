import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import { ChartReveal } from "@/components/charts/chart-reveal";
import { chartMotion } from "@/lib/chart-motion";
import { formatCount } from "@/utils/number";

import type { DonutSegment } from "./StatusDonut";

export interface StatusDonutRingProps {
  /** Segments with a non-zero value; the caller filters. */
  data: DonutSegment[];
}

/**
 * Just the ring of StatusDonut: the only recharts part of it. Loaded through
 * `lazyChart` from StatusDonut.tsx, so recharts stays out of /data-quality's
 * initial payload; import StatusDonut, not this. The centre figure and the
 * legend are plain text in StatusDonut and are pre-rendered; only this SVG
 * arrives later, into the box StatusDonut has already sized.
 */
export default function StatusDonutRing({ data }: StatusDonutRingProps) {
  return (
    <ChartReveal>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="label"
            cx="50%"
            cy="50%"
            innerRadius={62}
            outerRadius={92}
            paddingAngle={data.length > 1 ? 2 : 0}
            stroke="none"
            isAnimationActive={chartMotion()}
            animationDuration={900}
          >
            {data.map((s) => (
              <Cell key={s.key} fill={s.color} />
            ))}
          </Pie>
          <Tooltip
            formatter={(value: number, name) => [formatCount(value), name]}
            contentStyle={{
              borderRadius: 8,
              border: "1px solid hsl(var(--border))",
              fontSize: 13,
            }}
          />
        </PieChart>
      </ResponsiveContainer>
    </ChartReveal>
  );
}
