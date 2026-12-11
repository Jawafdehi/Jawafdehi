import {
  groupCount,
  mergeRelated,
  relatedGroups,
  relatedPage,
  sliceSizes,
  type RelatedFacets,
} from "@/lib/case-related";
import { getCasesCitingCourtCase, getCasesCitingEntity } from "@/services/jds-api";
import { searchArchive } from "@/services/search-api";
import type { Case } from "@/types/jds";

/**
 * The "related cases" queries of the entity and court-case pages, shared by the
 * components that render them and the SSR prefetch (entry-server.tsx), so the
 * server fills exactly the key the page reads. A hand-copied key drifted once
 * already (#440 → every /cases page served as a skeleton).
 *
 * These lists are the only links from an entity or court-case page to the case
 * pages that cite it, which is why they are server-rendered at all.
 */
export const ENTITY_RELATED_CASES_PAGE_SIZE = 50;
export const COURTCASE_RELATED_CASES_PAGE_SIZE = 20;

/**
 * One page of the cases citing an entity. Page 1 is the entity page itself;
 * page N is `/entity/<tail>/?page=N` (lib/entity-cases-page.ts), so a district
 * with 600 cases is walkable fifty at a time by plain links.
 */
export function entityRelatedCasesQuery(entityIri: string, page = 1) {
  return {
    queryKey: ["entity-related-cases", entityIri, page] as const,
    queryFn: () =>
      getCasesCitingEntity(entityIri, {
        page_size: ENTITY_RELATED_CASES_PAGE_SIZE,
        ...(page > 1 ? { page } : {}),
      }),
  };
}

// The group sizes are the same for every case page, so one read serves a
// Worker isolate (or a browser tab) for ten minutes.
// ponytail: an in-memory memo, per isolate. Move it to the edge cache if the
// facet read ever shows up in the API's load.
const FACETS_TTL_MS = 10 * 60 * 1000;
let facetsMemo: { at: number; value: Promise<RelatedFacets> } | null = null;

function caseFacets(now = Date.now()): Promise<RelatedFacets> {
  if (!facetsMemo || now - facetsMemo.at > FACETS_TTL_MS) {
    const value = searchArchive({ type: "case", page_size: 1 }).then((r) => r.facets as RelatedFacets);
    value.catch(() => {
      facetsMemo = null;
    });
    facetsMemo = { at: now, value };
  }
  return facetsMemo.value;
}

/** One link in a case page's "related cases" block. */
export interface RelatedCaseLink {
  slug: string;
  title: string;
}

/**
 * A case page's "related cases" block (lib/case-related.ts), from the existing
 * /api/search/: one facet read for the group sizes, then one small page per
 * group, in parallel. Keyed on the slug alone; the case's tags, places and
 * type come from the case itself, which the page has already loaded.
 */
export function caseRelatedCasesQuery(item: Pick<Case, "slug" | "tags" | "offence_type" | "case_type" | "entities">) {
  const slug = item.slug ?? "";
  return {
    queryKey: ["case-related-cases", slug] as const,
    queryFn: async (): Promise<RelatedCaseLink[]> => {
      const groups = relatedGroups(item);
      if (!slug || groups.length === 0) return [];
      const facets = await caseFacets();
      const sizes = sliceSizes(groups.length);
      const slices = await Promise.all(
        groups.map((group, i) =>
          searchArchive({
            type: "case",
            sort: "title",
            page_size: sizes[i],
            page: relatedPage(slug, group, groupCount(group, facets), sizes[i]),
            ...group,
          }).then((page) =>
            page.results.flatMap((hit) => {
              const linkSlug = hit.card?.slug ?? hit.url.match(/^\/case\/([^/?#]+)/)?.[1];
              const title = hit.title.ne || hit.title.en;
              return hit.type === "case" && linkSlug && title ? [{ slug: linkSlug, title }] : [];
            }),
          ),
        ),
      );
      return mergeRelated(slug, slices);
    },
  };
}

export function courtCaseRelatedCasesQuery(courtCaseIri: string) {
  return {
    queryKey: ["courtcase-related-cases", courtCaseIri] as const,
    queryFn: () => getCasesCitingCourtCase(courtCaseIri, { page_size: COURTCASE_RELATED_CASES_PAGE_SIZE }),
  };
}

/**
 * The canonical court-case @id: court and case number lowercased, matching the
 * backend's build_courtcase_iri. Shared by CourtCaseProfile and the SSR
 * prefetch so both key the related-cases query on the same IRI.
 */
export function courtCaseIri(court: string, caseNumber: string): string {
  return `https://jawafdehi.org/courtcase/${court.toLowerCase()}/${caseNumber.toLowerCase()}`;
}
