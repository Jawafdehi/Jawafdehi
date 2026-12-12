// SPDX-License-Identifier: Hippocratic-3.0
// Which page of an entity's case list a URL names.
//
// ⚠️ Imported by worker.ts: no imports at all, so the edge bundle stays small.
//
// An entity page lists the cases citing it fifty at a time. Page 1 is the
// entity URL itself; page N is `/entity/<tail>/?page=N`, linked from the page
// before and after it with plain hrefs (Google's pagination guidance), so a
// crawler can reach every case of a 600-case district.
//
// Only an exact `?page=N` (N ≥ 2) is a page. Anything else in the query is
// dropped by the edge (one cache entry per page), so `?page=1`, `?utm_source=`
// and garbage all render, and cache as, page 1.

/** The case-list page a query string names: 1 unless it is exactly `?page=N`, N ≥ 2. */
export function entityCasesPage(search: string): number {
  const params = new URLSearchParams(search);
  const values = params.getAll("page");
  if (values.length !== 1 || !/^[1-9]\d{0,3}$/.test(values[0])) return 1;
  return Number(values[0]);
}

/** The URL of one page of an entity's case list. */
export function entityCasesPagePath(tail: string, page: number): string {
  const base = `/entity/${tail.replace(/^\/+|\/+$/g, "")}/`;
  return page > 1 ? `${base}?page=${page}` : base;
}
