import { useMemo, useRef, useState, type FocusEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import NEPAL from "@/data/nepal-districts.json";
import { HUB_MIN_CASES, districtSlug, facetLabel, hubPath, type FacetCount } from "@/lib/browse-hubs";
import { classFor, pathsBBox, quantileClasses, type MapClass } from "@/lib/district-map";
import { formatCount } from "@/utils/number";

/**
 * /browse/: Nepal's 77 districts shaded by how many published cases are linked
 * to each, in quantile classes (lib/district-map.ts). A district with at least
 * HUB_MIN_CASES cases links to its hub. The map is plain SVG from committed
 * paths (scripts/build-nepal-districts.mjs), so it renders at the edge with no
 * geo library, and the chip list below it stays as the text equivalent.
 *
 * The three Kathmandu-valley districts hold the most cases and are the
 * smallest on the map, so an inset repeats them at a readable size.
 */

const PATHS: Readonly<Record<string, string>> = NEPAL.districts;
const NAMES = Object.keys(PATHS);
const VIEWBOX = NEPAL.viewBox.join(" ");
/** The inset's finer outlines of the three Kathmandu-valley districts. */
const VALLEY_PATHS: Readonly<Record<string, string>> = NEPAL.valley;
const VALLEY = Object.keys(VALLEY_PATHS);
const VALLEY_BOX = pathsBBox(Object.values(VALLEY_PATHS), 2);
type Point = readonly number[]; // [x, y]
const LABELS = NEPAL.labels as Readonly<Record<string, Point>>;
const VALLEY_LABELS = NEPAL.valleyLabels as Readonly<Record<string, Point>>;
/** Count labels' font size, in each view's own units (≈11–13px on screen). */
const LABEL_SIZE = 9.5;
const VALLEY_LABEL_SIZE = VALLEY_BOX[2] * 0.075;

const fill = (cls: MapClass | null) => `hsl(var(--map-${cls?.step ?? 0}))`;
/** Ink on the two palest fills, white on the rest (APCA, as the dataviz rules
 * pick it: white scores 60–98 on --map-2..5, ink 59 on --map-1 and 88 on --map-0). */
const labelInk = (cls: MapClass | null) => (!cls || cls.step === 1 ? "fill-foreground" : "fill-white");
const shape = "stroke-[hsl(var(--background))] [stroke-width:0.75] [vector-effect:non-scaling-stroke]";

interface Active {
  name: string;
  x: number;
  y: number;
}

export function NepalDistrictMap({ facets }: Readonly<{ facets: readonly FacetCount[] }>) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Active | null>(null);

  const counts = useMemo(() => new Map(facets.map((f) => [f.name, f.count])), [facets]);
  const classes = useMemo(() => quantileClasses(NAMES.map((n) => counts.get(n) ?? 0)), [counts]);
  const anyEmpty = NAMES.some((n) => !counts.get(n));

  const countText = (n: number) => t("browse.index.count", { n: formatCount(n, undefined, language) });
  const label = (name: string) => `${facetLabel("district", name, language)}: ${countText(counts.get(name) ?? 0)}`;
  const linked = (name: string) => (counts.get(name) ?? 0) >= HUB_MIN_CASES;
  const to = (name: string) => hubPath({ kind: "district", id: districtSlug(name), page: 1 });

  const at = (name: string, x: number, y: number) => {
    const r = box.current?.getBoundingClientRect();
    if (r) setActive({ name, x: x - r.left, y: y - r.top });
  };
  const onPointer = (name: string) => (e: PointerEvent) => at(name, e.clientX, e.clientY);
  const onFocus = (name: string) => (e: FocusEvent<Element>) => {
    const r = e.currentTarget.getBoundingClientRect();
    at(name, r.left + r.width / 2, r.top + r.height / 2);
  };
  const clear = () => setActive(null);

  /** Each district's count, printed at its label point. Decorative: every
   * district's name and count are already in its link's aria-label. */
  const countLabels = (points: Readonly<Record<string, Point>>, size: number, skip: readonly string[] = []) => (
    <g aria-hidden="true" className="pointer-events-none select-none font-medium tabular-nums">
      {Object.entries(points)
        .filter(([name]) => !skip.includes(name))
        .map(([name, [x, y]]) => {
          const n = counts.get(name) ?? 0;
          return (
            <text
              key={name}
              x={x}
              y={y}
              fontSize={size}
              textAnchor="middle"
              dominantBaseline="central"
              className={labelInk(classFor(n, classes))}
            >
              {formatCount(n, undefined, language)}
            </text>
          );
        })}
    </g>
  );

  const outline = (paths: Readonly<Record<string, string>>) =>
    active && paths[active.name] ? (
      <path
        d={paths[active.name]}
        className="pointer-events-none fill-none stroke-foreground [stroke-width:2] [vector-effect:non-scaling-stroke]"
      />
    ) : null;

  return (
    <figure className="mt-4">
      <div ref={box} className="relative" onPointerLeave={clear}>
        <svg viewBox={VIEWBOX} className="h-auto w-full" role="group" aria-label={t("browse.map.label")}>
          {NAMES.map((name) => {
            const path = (
              <path d={PATHS[name]} fill={fill(classFor(counts.get(name) ?? 0, classes))} className={shape} />
            );
            return linked(name) ? (
              <Link
                key={name}
                to={to(name)}
                aria-label={label(name)}
                className="outline-none"
                onPointerMove={onPointer(name)}
                onFocus={onFocus(name)}
                onBlur={clear}
              >
                {path}
              </Link>
            ) : (
              <g key={name} role="img" aria-label={label(name)} onPointerMove={onPointer(name)}>
                {path}
              </g>
            );
          })}
          <rect
            x={VALLEY_BOX[0]}
            y={VALLEY_BOX[1]}
            width={VALLEY_BOX[2]}
            height={VALLEY_BOX[3]}
            className="pointer-events-none fill-none stroke-muted-foreground [stroke-dasharray:3_2] [stroke-width:1] [vector-effect:non-scaling-stroke]"
          />
          <g className="hidden sm:inline">{countLabels(LABELS, LABEL_SIZE, VALLEY)}</g>
          {outline(PATHS)}
        </svg>

        {/* Inset: a second view of the same paths, mouse-only (the main map
            already gives every district a link and a label). */}
        <div className="absolute bottom-0 left-0 hidden w-[15%] sm:block rounded-lg border border-border bg-background p-1.5">
          <svg viewBox={VALLEY_BOX.join(" ")} className="h-auto w-full" aria-hidden="true">
            {VALLEY.map((name) => (
              <path
                key={name}
                d={VALLEY_PATHS[name]}
                fill={fill(classFor(counts.get(name) ?? 0, classes))}
                className={`${shape} ${linked(name) ? "cursor-pointer" : ""}`}
                onPointerMove={onPointer(name)}
                onClick={linked(name) ? () => navigate(to(name)) : undefined}
              />
            ))}
            {countLabels(VALLEY_LABELS, VALLEY_LABEL_SIZE)}
            {outline(VALLEY_PATHS)}
          </svg>
          <p className="px-0.5 pt-0.5 text-[11px] leading-4 text-muted-foreground">{t("browse.map.valley")}</p>
        </div>

        {active ? (
          <div
            role="presentation"
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+12px)] whitespace-nowrap rounded-md border border-border bg-background px-2.5 py-1.5 text-[13px] shadow-elev-sm"
            style={{ left: active.x, top: active.y }}
          >
            <span className="font-medium text-foreground">{facetLabel("district", active.name, language)}</span>
            <span className="text-muted-foreground"> · {countText(counts.get(active.name) ?? 0)}</span>
          </div>
        ) : null}
      </div>

      <figcaption className="mt-4 space-y-2 text-[13px] text-muted-foreground">
        <p className="font-medium text-foreground">{t("browse.map.legend")}</p>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {classes.map((c) => (
            <li key={c.step} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block h-3 w-5 rounded-sm" style={{ background: fill(c) }} />
              {c.min === c.max
                ? formatCount(c.min, undefined, language)
                : `${formatCount(c.min, undefined, language)}–${formatCount(c.max, undefined, language)}`}
            </li>
          ))}
          {anyEmpty ? (
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block h-3 w-5 rounded-sm" style={{ background: fill(null) }} />
              {t("browse.map.none")}
            </li>
          ) : null}
        </ul>
        <p className="max-w-3xl">{t("browse.map.note")}</p>
      </figcaption>
    </figure>
  );
}
