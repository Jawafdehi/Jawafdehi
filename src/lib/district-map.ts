// Pure helpers for the /browse/ district map (components/browse/NepalDistrictMap).
//
// Case counts are very skewed (Kathmandu alone holds about a fifth of every
// district link), so a linear colour scale would paint Kathmandu dark and the
// other 76 districts the same pale blue. Quantile classes give each colour step
// roughly the same number of districts instead, and the legend states each
// class's actual range.

export const MAP_CLASSES = 5;

export interface MapClass {
  /** 1..MAP_CLASSES: the --map-N colour token. */
  step: number;
  min: number;
  max: number;
}

/**
 * Split positive counts into at most `k` quantile classes. Ties never straddle
 * a break, so a class may be dropped when many districts share one count; the
 * remaining classes keep their place on the ramp by spreading over 1..k.
 */
export function quantileClasses(counts: readonly number[], k = MAP_CLASSES): MapClass[] {
  const values = counts.filter((n) => n > 0).sort((a, b) => a - b);
  if (!values.length) return [];
  const groups: number[][] = [];
  let current: number[] = [];
  values.forEach((v, i) => {
    const bucket = Math.min(k - 1, Math.floor((i * k) / values.length));
    // Start a new group at a bucket boundary, unless v ties the previous value.
    if (current.length && bucket > groups.length && v !== current.at(-1)) {
      groups.push(current);
      current = [];
    }
    current.push(v);
  });
  groups.push(current);
  const spread = (i: number) => (groups.length === 1 ? k : Math.round(1 + (i * (k - 1)) / (groups.length - 1)));
  return groups.map((g, i) => ({ step: spread(i), min: g[0], max: g.at(-1)! }));
}

/** The class a count falls in, or null for zero (no cases). */
export function classFor(count: number, classes: readonly MapClass[]): MapClass | null {
  if (count <= 0) return null;
  return classes.find((c) => count <= c.max) ?? classes.at(-1) ?? null;
}

/** Bounding box [x, y, width, height] of absolute-coordinate M/L/Z paths. */
export function pathsBBox(paths: readonly string[], pad = 0): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const d of paths) {
    const nums = d.match(/-?\d+(?:\.\d+)?/g) ?? [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const x = Number(nums[i]);
      const y = Number(nums[i + 1]);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  return [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad];
}
