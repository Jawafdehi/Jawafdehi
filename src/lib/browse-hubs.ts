// SPDX-License-Identifier: Hippocratic-3.0
// The case hub pages: every published case listed by the kind of office it is
// linked to, by charge, or by district, under /browse/ (SEO investigation
// 2026-12-11, action 5). A hub is a search the edge renders with plain <a href>
// links to all its cases, page by page, so it is both a search target
// ("मालपोत घुस मुद्दा") and a crawl path into the archive.
//
// ⚠️ Imported by worker.ts, so RELATIVE imports only — see
// tests/ssr/worker-import-graph.test.ts.
//
// Where each kind comes from (no new taxonomy):
//   - charge:   the case_tags vocabulary's `kind: offence` ids, filtered with
//               ?tags=. data/case-tag-kinds.json is the vocabulary's id → kind,
//               a sibling of data/case-tags.json (the labels) refreshed from the
//               same file (the API's case_tags/vocabulary.yml):
//                 python3 -c 'import yaml,json,sys; d=yaml.safe_load(open(sys.argv[1]));
//                   print(json.dumps({t["id"]: t["kind"] for t in sorted(d["tags"],
//                   key=lambda t: t["id"])}, ensure_ascii=False, indent=1))'
//                   ../JawafdehiAPI/case_tags/vocabulary.yml > src/data/case-tag-kinds.json
//               Kept apart from case-tags.json because that one loads with every
//               page, and only the hubs need the kinds.
//   - district: the 77 districts in the API's canonical spelling (the district
//               courts' names in data/court-names.ts, the same table the API's
//               `district` facet uses), filtered with ?district=.
//   - office:   the API's `office_type` scope, which the indexer derives from the
//               names of the organizations bound to a case
//               (cases.search_index.case_office_types in the API).

import CASE_TAG_KINDS from "../data/case-tag-kinds.json";
import CASE_TAGS from "../data/case-tags.json";
import { COURT_NAMES } from "../data/court-names";

export type HubKind = "office" | "charge" | "district";

export interface Hub {
  kind: HubKind;
  /** The URL id: a tag id, an office id, or a lower-case district name. */
  id: string;
  page: number;
}

/** A hub with fewer published cases than this is not a page (404). */
export const HUB_MIN_CASES = 3;

/** Cases per hub page. The search API's page-size ceiling. */
export const HUB_PAGE_SIZE = 50;

/** Pages past the API's 10k offset window cannot be served. */
export const HUB_MAX_PAGE = Math.floor(10_000 / HUB_PAGE_SIZE);

export interface Labels {
  en: string;
  ne: string;
}

/** The office kinds, in the API's `office_type` vocabulary (URL id → API value). */
export const OFFICES: Readonly<Record<string, Labels & { scope: string }>> = {
  "land-revenue": { scope: "land_revenue", ne: "मालपोत कार्यालय", en: "Land Revenue Office" },
  survey: { scope: "survey", ne: "नापी कार्यालय", en: "Survey Office" },
  "transport-management": {
    scope: "transport_management",
    ne: "यातायात व्यवस्था कार्यालय",
    en: "Transport Management Office",
  },
  customs: { scope: "customs", ne: "भन्सार कार्यालय", en: "Customs Office" },
  forest: { scope: "forest", ne: "वन कार्यालय", en: "Forest Office" },
};

const TAGS = CASE_TAGS as Record<string, Labels>;
const KINDS = CASE_TAG_KINDS as Record<string, string>;

/** Charge ids: the vocabulary's offence tags (that have labels). */
export const CHARGES: readonly string[] = Object.keys(KINDS).filter((id) => KINDS[id] === "offence" && TAGS[id]);

/** District name (API spelling) → labels, from the district courts' names. */
export const DISTRICTS: Readonly<Record<string, Labels>> = Object.fromEntries(
  Object.values(COURT_NAMES)
    .map((c) => [/^District Court (.+)$/.exec(c.en)?.[1], /^जिल्ला अदालत (.+)$/.exec(c.ne)?.[1]] as const)
    .filter((pair): pair is readonly [string, string] => Boolean(pair[0] && pair[1]))
    .map(([en, ne]) => [en, { en, ne }]),
);

const DISTRICT_BY_SLUG: Readonly<Record<string, string>> = Object.fromEntries(
  Object.keys(DISTRICTS).map((name) => [districtSlug(name), name]),
);

export function districtSlug(name: string): string {
  return name.toLowerCase();
}

/** The API's district name for a URL id, or undefined. */
export function districtName(slug: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(DISTRICT_BY_SLUG, slug) ? DISTRICT_BY_SLUG[slug] : undefined;
}

function isKnown(kind: HubKind, id: string): boolean {
  if (kind === "office") return Object.prototype.hasOwnProperty.call(OFFICES, id);
  if (kind === "charge") return CHARGES.includes(id);
  return districtName(id) !== undefined;
}

export function hubLabel(hub: Pick<Hub, "kind" | "id">, language: string): string {
  const pick = (l: Labels) => (language === "ne" ? l.ne : l.en);
  if (hub.kind === "office") return pick(OFFICES[hub.id]);
  if (hub.kind === "charge") return pick(TAGS[hub.id]);
  return pick(DISTRICTS[districtName(hub.id) ?? ""] ?? { en: hub.id, ne: hub.id });
}

/** A /browse page that is not one hub's case list. */
export type BrowsePage = "index" | "district-map";

/**
 * What a /browse URL names: "index" for /browse/, "district-map" for the
 * district map at /browse/district/, a Hub, or null when it is not a browse
 * page at all (an unknown id, an extra parameter, a bad page number).
 * Shared by the Worker (whether to render, and under which URL) and the page.
 * The map's own ?d= (the district it opens on) is read by the page after it
 * hydrates; like utm_*, it does not change what the edge renders.
 */
export function parseBrowsePath(pathname: string, search = ""): BrowsePage | Hub | null {
  const parts = pathname.replace(/\/+$/, "").split("/").slice(1);
  if (parts[0] !== "browse") return null;
  // Only ?page= changes what a hub shows. Anything else (utm_*, a stray ?q=)
  // is ignored: the edge renders the page under hubPath(), its canonical.
  const pages = new URLSearchParams(search).getAll("page");
  if (pages.length > 1 || (pages.length === 1 && !/^[1-9]\d{0,3}$/.test(pages[0]))) return null;
  const page = pages.length ? Number(pages[0]) : null;
  if (parts.length === 1) return page === null || page === 1 ? "index" : null;
  if (parts.length === 2 && parts[1] === "district") return page === null || page === 1 ? "district-map" : null;
  if (parts.length !== 3) return null;
  const kind = parts[1] as HubKind;
  let id: string;
  try {
    id = decodeURIComponent(parts[2]);
  } catch {
    return null;
  }
  if (!["office", "charge", "district"].includes(kind) || !isKnown(kind, id)) return null;
  const resolved = page ?? 1;
  if (resolved > HUB_MAX_PAGE) return null;
  return { kind, id, page: resolved };
}

/** The one canonical URL for a hub page (slash-terminated, ?page= from 2). */
export function hubPath(hub: BrowsePage | Hub): string {
  if (hub === "index") return "/browse/";
  if (hub === "district-map") return "/browse/district/";
  const base = `/browse/${hub.kind}/${encodeURIComponent(hub.id)}/`;
  return hub.page > 1 ? `${base}?page=${hub.page}` : base;
}

/** The search filter a hub applies (repeatable params, as ArchiveSearchParams). */
export function hubFilter(hub: Pick<Hub, "kind" | "id">): Record<string, string[]> {
  if (hub.kind === "office") return { office_type: [OFFICES[hub.id].scope] };
  if (hub.kind === "charge") return { tags: [hub.id] };
  return { district: [districtName(hub.id) ?? hub.id] };
}

export interface FacetCount {
  name: string;
  count: number;
}

/**
 * The hub pages worth listing (index page and sitemap): every charge and
 * district whose facet count reaches HUB_MIN_CASES, biggest first, and every
 * office whose count does.
 */
export function listedHubs(
  facets: { tags?: FacetCount[]; district?: FacetCount[] },
  officeCounts: Record<string, number>,
): { kind: HubKind; id: string; count: number }[] {
  const big = (f: FacetCount) => f.count >= HUB_MIN_CASES;
  const byCount = (a: { count: number }, b: { count: number }) => b.count - a.count;
  return [
    ...Object.keys(OFFICES)
      .filter((id) => (officeCounts[id] ?? 0) >= HUB_MIN_CASES)
      .map((id) => ({ kind: "office" as const, id, count: officeCounts[id] }))
      .sort(byCount),
    ...(facets.tags ?? [])
      .filter((f) => big(f) && CHARGES.includes(f.name))
      .sort(byCount)
      .map((f) => ({ kind: "charge" as const, id: f.name, count: f.count })),
    ...(facets.district ?? [])
      .filter((f) => big(f) && DISTRICTS[f.name])
      .sort(byCount)
      .map((f) => ({ kind: "district" as const, id: districtSlug(f.name), count: f.count })),
  ];
}

/**
 * Whether the API applied the hub's filter. Only the office scope can be
 * silently ignored (by an API older than it), and then its hits lack
 * `extra.office_type`. Charges and districts are long-standing facets.
 */
export function scopeApplied(
  hub: Pick<Hub, "kind" | "id">,
  response: { count: number; results: readonly { extra?: { office_type?: string[] } }[] },
): boolean {
  if (hub.kind !== "office" || response.count === 0) return true;
  const scope = OFFICES[hub.id]?.scope;
  return response.results.length > 0 && response.results.every((r) => r.extra?.office_type?.includes(scope));
}

export interface HubIntroFacts {
  count: number;
  /** Court dates (AD "YYYY-MM-DD") of the earliest and latest case, when known. */
  first: string | null;
  last: string | null;
  /** Up to three {name, count}: districts for office/charge hubs. */
  topDistricts: FacetCount[];
  /** Up to three offence tags with counts, for office/district hubs. */
  topCharges: FacetCount[];
}

interface SummaryHit {
  extra?: { proceedings_started_on?: string | null };
  card?: { proceedings_started_on?: string | null } | null;
}

function courtDate(hit: SummaryHit | undefined): string | null {
  const value = hit?.card?.proceedings_started_on ?? hit?.extra?.proceedings_started_on ?? null;
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}

/**
 * The facts a hub's intro states, from its two summary queries and nothing
 * else: no wording here, so the numbers are testable without the copy.
 * Dates are court registration dates (`proceedings_started_on`); a case without
 * one never sets the range.
 */
export function hubIntroFacts(
  hub: Pick<Hub, "kind">,
  newest: { count: number; results: readonly SummaryHit[]; facets?: { tags?: FacetCount[]; district?: FacetCount[] } },
  oldest: { results: readonly SummaryHit[] },
): HubIntroFacts {
  const dated = newest.results.map(courtDate).filter((d): d is string => d !== null);
  const top = (list: FacetCount[] | undefined, keep: (f: FacetCount) => boolean) =>
    [...(list ?? [])].filter(keep).sort((a, b) => b.count - a.count).slice(0, 3);
  return {
    count: newest.count,
    first: courtDate(oldest.results[0]),
    last: dated.sort().at(-1) ?? null,
    topDistricts: hub.kind === "district" ? [] : top(newest.facets?.district, (f) => Boolean(DISTRICTS[f.name])),
    topCharges: hub.kind === "charge" ? [] : top(newest.facets?.tags, (f) => CHARGES.includes(f.name)),
  };
}

/** A facet value's label: a district's or a charge tag's name. */
export function facetLabel(kind: "district" | "charge", name: string, language: string): string {
  return kind === "district" ? hubLabel({ kind, id: districtSlug(name) }, language) : hubLabel({ kind, id: name }, language);
}
