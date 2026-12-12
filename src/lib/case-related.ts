// The "related cases" block of a case page, built from the existing search API.
//
// A case page used to link to no other case, so a crawler could reach most
// cases only through the sitemap. This block links each case to up to ten
// published cases (search only holds published ones) that share its charge,
// its district or its offence type.
//
// Which ten matters for crawling, not just for reading. "The newest cases with
// this tag" would point all 900 bribery cases at the same few pages. Instead
// each case gets one small slice of each group, chosen by a hash of its own
// slug: different cases get different slices, so between them they link the
// whole group, and the same case always gets the same slice (stable HTML,
// stable edge cache).

/**
 * One group a case's related cases are drawn from, as /api/search/ filters:
 * its charge (first tag), its district, or its offence type.
 */
export interface RelatedGroup {
  tags?: string[];
  district?: string[];
  case_type?: string[];
}

/** Links in the block, shared out over the groups by {@link sliceSizes}. */
export const RELATED_LIMIT = 10;

/**
 * How many links each of `groups` groups gets: an even share of the limit,
 * the remainder to the last (the broadest). Three groups get 3, 3, 4: every
 * slot is used, so no group's slice is cut off by the limit, which would leave
 * the cases at the end of each slice linked by fewer pages.
 */
export function sliceSizes(groups: number, limit = RELATED_LIMIT): number[] {
  if (groups <= 0) return [];
  const share = Math.floor(limit / groups);
  return Array.from({ length: groups }, (_, i) => (i === groups - 1 ? limit - share * (groups - 1) : share));
}

/** The search facets a group's size is read from. */
export interface RelatedFacets {
  tags?: { name: string; count: number }[];
  district?: { name: string; count: number }[];
  case_type?: { name: string; count: number }[];
}

/**
 * The groups for a case: its first tag (the charge: curated tags lead with
 * it), its first district (by English name, the search facet's value) and its
 * offence type.
 *
 * ponytail: no "same office" group. /api/search/ has no office facet, and the
 * `?entity=` filter on /api/cases/ is ~1.5 s and uncacheable, too slow for
 * the edge render. Add one when search gets an office facet.
 */
export function relatedGroups(item: {
  tags?: readonly string[] | null;
  offence_type?: string | null;
  case_type?: string | null;
  entities?: readonly { entity_type?: string | null; display_name?: string | null; nes_id?: string | null }[] | null;
}): RelatedGroup[] {
  const groups: RelatedGroup[] = [];
  const charge = (item.tags ?? []).find(Boolean);
  if (charge) groups.push({ tags: [charge] });
  const district = (item.entities ?? [])
    .filter((e) => (e.nes_id ?? "").includes("/entity/location/district/") && e.display_name)
    .map((e) => e.display_name as string)
    .sort()[0];
  if (district) groups.push({ district: [district] });
  const offence = item.offence_type || item.case_type;
  if (offence) groups.push({ case_type: [offence] });
  return groups;
}

/** How many cases a group holds, from the facets of an unfiltered case search. */
export function groupCount(group: RelatedGroup, facets: RelatedFacets | undefined): number {
  const [key, values] = Object.entries(group)[0] ?? [];
  const bucket = facets?.[key as keyof RelatedFacets]?.find((f) => f.name === values?.[0]);
  return bucket?.count ?? 0;
}

/** FNV-1a, 32-bit: a stable, dependency-free hash. Not for security. */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Which page (1-based, `perPage` rows each) of a `count`-case group this case links to. */
export function relatedPage(slug: string, group: RelatedGroup, count: number, perPage: number): number {
  const pages = Math.max(1, Math.ceil(count / perPage));
  return (hash32(`${slug}|${JSON.stringify(group)}`) % pages) + 1;
}

/** The slugs to link, in group order, without the case itself or repeats, at most `limit`. */
export function mergeRelated<T extends { slug: string }>(selfSlug: string, slices: readonly T[][], limit = RELATED_LIMIT): T[] {
  const seen = new Set([selfSlug]);
  const out: T[] = [];
  for (const slice of slices) {
    for (const row of slice) {
      if (seen.has(row.slug)) continue;
      seen.add(row.slug);
      out.push(row);
    }
  }
  return out.slice(0, limit);
}
