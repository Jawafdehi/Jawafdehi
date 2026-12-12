import { searchArchive } from "@/services/search-api";
import { HUB_MIN_CASES, HUB_PAGE_SIZE, OFFICES, hubFilter, scopeApplied, type Hub } from "@/lib/browse-hubs";
import type { ArchiveSearchParams } from "@/types/search";

/**
 * The hub pages' queries, shared by the page (pages/BrowseHub.tsx) and the edge
 * prefetch (entry-server.tsx) so both read and write the same cache keys.
 */

type HubRef = Pick<Hub, "kind" | "id">;

function params(hub: HubRef, extra: ArchiveSearchParams): ArchiveSearchParams {
  return { type: "case", ...hubFilter(hub), ...extra };
}

/** One page of the hub's cases, newest first. */
export function hubListQuery(hub: Hub) {
  return {
    queryKey: ["browse-hub-list", hub.kind, hub.id, hub.page] as const,
    queryFn: async () => {
      const response = await searchArchive(
        params(hub, { sort: "newest", page: hub.page, page_size: HUB_PAGE_SIZE, include_facets: false }),
      );
      // A page past the last one is not a page.
      if (hub.page > 1 && response.results.length === 0) throw new HubNotFoundError(`no page ${hub.page}`);
      return response;
    },
  };
}

/** A hub that has too few cases, or whose filter the API did not apply. */
export class HubNotFoundError extends Error {
  // Shaped like an HTTP client's 404 so reportPrefetch (lib/ssr-prefetch) reads
  // the status and the edge answers a real 404, and so no retry policy that
  // retries "no response" errors retries this one.
  readonly response = { status: 404 } as const;
}

/**
 * The intro's numbers: the count and facets (top districts, top charges) from
 * the newest-first query, and the court dates at both ends. Ten from the newest
 * end, because a case with no court date sorts by its creation date and can
 * top that list; `oldest` reaches real court dates first.
 */
export function hubSummaryQuery(hub: HubRef) {
  return {
    queryKey: ["browse-hub-summary", hub.kind, hub.id] as const,
    queryFn: async () => {
      const [newest, oldest] = await Promise.all([
        searchArchive(params(hub, { sort: "newest", page_size: 10 })),
        searchArchive(params(hub, { sort: "oldest", page_size: 1, include_facets: false })),
      ]);
      if (newest.count < HUB_MIN_CASES || !scopeApplied(hub, newest)) {
        throw new HubNotFoundError(`no hub ${hub.kind}/${hub.id}`);
      }
      return { newest, oldest };
    },
  };
}

/** The /browse/ index: the case facets, and each office's case count. */
export function hubIndexQuery() {
  return {
    queryKey: ["browse-hub-index"] as const,
    queryFn: async () => {
      const ids = Object.keys(OFFICES);
      const [all, ...offices] = await Promise.all([
        searchArchive({ type: "case", page_size: 1 }),
        ...ids.map((id) => searchArchive(params({ kind: "office", id }, { page_size: 1, include_facets: false }))),
      ]);
      const officeCounts: Record<string, number> = {};
      ids.forEach((id, i) => {
        // An API that predates the office_type scope ignores it and answers
        // with every case: count it only when the hit proves the scope applied.
        officeCounts[id] = scopeApplied({ kind: "office", id }, offices[i]) ? offices[i].count : 0;
      });
      // total: the published-case count, for the district map's intro.
      return { facets: all.facets, officeCounts, total: all.count };
    },
  };
}
