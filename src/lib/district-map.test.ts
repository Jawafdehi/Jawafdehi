import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { MAP_CLASSES, classFor, pathsBBox, quantileClasses } from "@/lib/district-map";

describe("quantileClasses", () => {
  it("gives a skewed distribution its own top class instead of one dark outlier", () => {
    // Shaped like the live facet: one huge district, a long tail.
    const counts = [702, 143, 138, 125, 123, 123, 118, 116, 105, 95, 40, 30, 22, 15, 12, 9, 7, 5, 4, 3];
    const classes = quantileClasses(counts);
    expect(classes).toHaveLength(MAP_CLASSES);
    expect(classes.map((c) => c.step)).toEqual([1, 2, 3, 4, 5]);
    expect(classes[0].min).toBe(3);
    expect(classes.at(-1)!.max).toBe(702);
    // Kathmandu does not sit alone: its class holds other districts too.
    expect(classes.at(-1)!.min).toBeLessThan(702);
  });

  it("ignores zero counts (they get the no-cases colour)", () => {
    expect(quantileClasses([0, 0, 0])).toEqual([]);
    expect(classFor(0, quantileClasses([1, 2, 3]))).toBeNull();
  });

  it("never splits a tie across classes, and still spans the ramp", () => {
    const classes = quantileClasses([1, 1, 1, 1, 1, 1, 1, 1, 9]);
    expect(classes).toEqual([
      { step: 1, min: 1, max: 1 },
      { step: 5, min: 9, max: 9 },
    ]);
  });

  it("puts every positive count in exactly one class, in ramp order", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 1000 }), { maxLength: 77 }), (counts) => {
        const classes = quantileClasses(counts);
        classes.forEach((c, i) => {
          expect(c.min).toBeLessThanOrEqual(c.max);
          if (i) {
            expect(c.min).toBeGreaterThan(classes[i - 1].max);
            expect(c.step).toBeGreaterThan(classes[i - 1].step);
          }
        });
        for (const n of counts.filter((v) => v > 0)) {
          const c = classFor(n, classes)!;
          expect(n).toBeGreaterThanOrEqual(c.min);
          expect(n).toBeLessThanOrEqual(c.max);
        }
      }),
    );
  });
});

describe("pathsBBox", () => {
  it("bounds absolute M/L/Z paths, with padding", () => {
    expect(pathsBBox(["M1 2L5 2L5 8Z", "M3 0.5L4 1Z"], 1)).toEqual([0, -0.5, 6, 9.5]);
  });
});
