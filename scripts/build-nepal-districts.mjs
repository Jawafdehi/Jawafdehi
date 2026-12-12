// Regenerates src/data/nepal-districts.json — the 77 district outlines the
// /browse/ district map draws as SVG paths.
//
// Run manually when the outlines need refreshing; the output is committed, so a
// normal build never needs network access:
//
//   node scripts/build-nepal-districts.mjs
//
// Source data: Acesmndr/nepal-geojson (MIT), pinned to one commit below. It
// carries Nepal's official outline as published in May 2020, including
// Kalapani, Lipulekh and Limpiyadhura (Darchula reaches 30.47°N, 80.36°E). Any
// replacement source MUST keep that outline; the test in
// src/components/browse/NepalDistrictMap.test.ts checks Darchula's extent.
//
// Simplification keeps the districts' topology: neighbouring districts share
// exact vertices in the source, so every ring is cut at "junctions" (where the
// set of districts owning a vertex changes) and each border run is simplified
// once, in a canonical direction, and reused by both sides. Simplifying each
// polygon on its own would leave slivers and overlaps along shared borders.
//
// Output is projected already (an equirectangular projection scaled by
// cos(28.4°), Nepal's mid-latitude — no visible distortion at this size), so
// the component needs no geo library: each district is one SVG path string.

import { writeFileSync } from "node:fs";

const COMMIT = "a84cf47b408975298c00370436b34da802303562";
const SOURCE = `https://raw.githubusercontent.com/Acesmndr/nepal-geojson/${COMMIT}/generated-geojson/nepal-with-districts-acesmndr.geojson`;
const OUT = "src/data/nepal-districts.json";

const WIDTH = 1000; // viewBox width; height follows from the projection
const PAD = 4; // viewBox padding, so the outline's stroke is not clipped
const TOLERANCE = 0.7; // Douglas–Peucker tolerance in viewBox units
const PRECISION = 1; // decimals in the path strings
const VALLEY = ["Kathmandu", "Lalitpur", "Bhaktapur"]; // the inset's districts
const VALLEY_TOLERANCE = 0.08;
const VALLEY_PRECISION = 2;

// Source name → the API's district name (the district courts' names in
// src/data/court-names.ts). Everything else is the source name in title case.
// Rukum and Nawalparasi were split in 2015; the courts kept their seats:
// District Court Rukum sits in Musikot (Western Rukum), District Court
// Rukumkot in Rukumkot (Eastern Rukum), District Court Nawalparasi in Parasi.
const RENAME = {
  DHANUSA: "Dhanusha",
  "EASTERN RUKUM": "Rukumkot",
  "WESTERN RUKUM": "Rukum",
  KAPILVASTU: "Kapilbastu",
  PARASI: "Nawalparasi",
  SINDHUPALCHOK: "Sindhupalchowk",
  TANAHU: "Tanahun",
  TEHRATHUM: "Therathum",
};

const titleCase = (s) => s.charAt(0) + s.slice(1).toLowerCase();

/** Perpendicular distance from p to the segment a→b. */
function segDistance(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Douglas–Peucker on an open polyline; keeps both ends. */
function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop();
    let max = 0;
    let idx = -1;
    for (let i = lo + 1; i < hi; i++) {
      const d = segDistance(points[i], points[lo], points[hi]);
      if (d > max) [max, idx] = [d, i];
    }
    if (max > tolerance) {
      keep[idx] = 1;
      stack.push([lo, idx], [idx, hi]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

const key = (p) => `${p[0]},${p[1]}`;
const before = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

/** Simplify a border run identically whichever side walks it. */
function simplifyRun(run, tolerance) {
  const flip = before(run.at(-1), run[0]) || (key(run[0]) === key(run.at(-1)) && before(run.at(-2), run[1]));
  const canon = flip ? [...run].reverse() : run;
  const out = simplify(canon, tolerance);
  return flip ? out.reverse() : out;
}

const res = await fetch(SOURCE);
if (!res.ok) throw new Error(`fetch ${SOURCE}: ${res.status}`);
const geo = await res.json();

// Every source ring is a single outer ring (no holes, no multipolygons); fail
// loudly rather than draw something half-right if a refresh changes that.
const rings = geo.features.map((f) => {
  if (f.geometry.type !== "Polygon" || f.geometry.coordinates.length !== 1) {
    throw new Error(`${f.properties.DISTRICT}: expected one outer ring`);
  }
  return f.geometry.coordinates[0].slice(0, -1); // drop the closing vertex
});

let [minLon, minLat, maxLon, maxLat] = [Infinity, Infinity, -Infinity, -Infinity];
for (const ring of rings) {
  for (const [lon, lat] of ring) {
    minLon = Math.min(minLon, lon);
    maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
}
const kx = Math.cos((28.4 * Math.PI) / 180);
const scale = (WIDTH - 2 * PAD) / ((maxLon - minLon) * kx);
const HEIGHT = Math.ceil((maxLat - minLat) * scale + 2 * PAD);
const project = ([lon, lat]) => [PAD + (lon - minLon) * kx * scale, PAD + (maxLat - lat) * scale];

// Which districts own each source vertex (keyed before projection, so float
// noise in the projection cannot split a shared vertex).
const owners = new Map();
rings.forEach((ring, i) => {
  for (const p of ring) {
    const k = key(p);
    if (!owners.has(k)) owners.set(k, new Set());
    owners.get(k).add(i);
  }
});
const ownerKey = (p) => [...owners.get(key(p))].sort((a, b) => a - b).join(",");

// Some shared borders carry extra vertices on one side only (e.g. Baitadi–
// Darchula alternates shared and one-sided points). Each one-sided point would
// count as a junction, so the border would never simplify and the two sides
// would not match. Drop short runs (≤ 3) of one-sided vertices whose two ends
// are shared with the same neighbours: they are detail along that one border.
const MAX_STRAY = 3;
rings.forEach((ring, i) => {
  const n = ring.length;
  const solo = ring.map((p) => owners.get(key(p)).size === 1);
  const drop = new Uint8Array(n);
  for (let j = 0; j < n; j++) {
    if (!solo[j] || solo[(j - 1 + n) % n]) continue; // j starts a run of solo vertices
    let len = 0;
    while (len < n && solo[(j + len) % n]) len++;
    const prev = ring[(j - 1 + n) % n];
    const next = ring[(j + len) % n];
    if (len <= MAX_STRAY && ownerKey(prev) === ownerKey(next)) {
      for (let s = 0; s < len; s++) drop[(j + s) % n] = 1;
    }
  }
  rings[i] = ring.filter((_, j) => !drop[j]);
});

/** Distance from p to the nearest edge of a closed ring, negative outside. */
function signedEdgeDistance(p, ring) {
  let inside = false;
  let min = Infinity;
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    const [ax, ay] = ring[a];
    const [bx, by] = ring[b];
    if (ay > p[1] !== by > p[1] && p[0] < ((bx - ax) * (p[1] - ay)) / (by - ay) + ax) inside = !inside;
    min = Math.min(min, segDistance(p, ring[a], ring[b]));
  }
  return inside ? min : -min;
}

/**
 * Where to print a district's count: the interior point farthest from every
 * edge (the "pole of inaccessibility"), found by a 1px grid search. A centroid
 * would land outside crescent-shaped districts such as Sindhupalchowk.
 */
function labelPoint(ring) {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  let best = [ring[0], -Infinity];
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1) {
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) {
      const d = signedEdgeDistance([x, y], ring);
      if (d > best[1]) best = [[x, y], d];
    }
  }
  return best[0].map((v) => Number(v.toFixed(1)));
}

/** District i's outline as an SVG path (and its label point), simplified to `tolerance` px. */
function outline(i, tolerance, precision) {
  const ring = rings[i];
  const n = ring.length;
  const junction = ring.map((p, j) => {
    const own = ownerKey(p);
    return own !== ownerKey(ring[(j - 1 + n) % n]) || own !== ownerKey(ring[(j + 1) % n]) || owners.get(key(p)).size > 2;
  });
  const starts = junction.flatMap((isJ, j) => (isJ ? [j] : []));
  // A ring with no junction (an island) is split at its first vertex and the
  // vertex farthest from it, so Douglas–Peucker has two fixed ends to work to.
  if (starts.length === 0) {
    let far = 0;
    ring.forEach((p, j) => {
      if (Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]) > Math.hypot(ring[far][0] - ring[0][0], ring[far][1] - ring[0][1])) far = j;
    });
    starts.push(0, far);
  }
  // Simplify in viewBox units (TOLERANCE is in pixels, not degrees). The
  // projection is deterministic, so a shared vertex projects identically on
  // both sides and the canonical-direction trick still holds.
  const projected = ring.map(project);
  const out = [];
  starts.forEach((s, idx) => {
    const e = starts[(idx + 1) % starts.length];
    const run = [];
    for (let j = s; ; j = (j + 1) % n) {
      run.push(projected[j]);
      if (j === e && run.length > 1) break;
    }
    const simple = simplifyRun(run, tolerance);
    out.push(...simple.slice(0, -1)); // the next run starts with this one's end
  });
  const fmt = (v) => Number(v.toFixed(precision));
  return { d: `M${out.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join("L")}Z`, label: labelPoint(out) };
}

const nameOf = (i) => RENAME[geo.features[i].properties.DISTRICT] ?? titleCase(geo.features[i].properties.DISTRICT);
const districts = {};
const valley = {};
const labels = {}; // [x, y] per district: where its count is printed
const valleyLabels = {};
rings.forEach((_, i) => {
  const name = nameOf(i);
  if (districts[name]) throw new Error(`duplicate district ${name}`);
  const main = outline(i, TOLERANCE, PRECISION);
  districts[name] = main.d;
  labels[name] = main.label;
  // The Kathmandu-valley inset magnifies these three about 8x, so they get a
  // finer outline of their own; the main map keeps the coarse one.
  if (VALLEY.includes(name)) {
    const fine = outline(i, VALLEY_TOLERANCE, VALLEY_PRECISION);
    valley[name] = fine.d;
    valleyLabels[name] = fine.label;
  }
});
if (Object.keys(valley).length !== VALLEY.length) throw new Error("valley districts missing");

const data = {
  source: `Acesmndr/nepal-geojson@${COMMIT} (MIT) — official outline of May 2020`,
  generatedBy: "scripts/build-nepal-districts.mjs",
  viewBox: [0, 0, WIDTH, HEIGHT],
  districts: Object.fromEntries(Object.entries(districts).sort(([a], [b]) => a.localeCompare(b))),
  labels: Object.fromEntries(Object.entries(labels).sort(([a], [b]) => a.localeCompare(b))),
  valley,
  valleyLabels,
};
writeFileSync(OUT, `${JSON.stringify(data, null, 1)}\n`);
console.log(`${OUT}: ${Object.keys(districts).length} districts, ${JSON.stringify(data).length} bytes`);
