import type { SourceDocBlock, SourceDocStats } from "@/lib/source-documents";

/**
 * A `/api/statistics/source-documents/` payload with the keys the public
 * section reads (the API serves more), figures from the 2026-11-29 production
 * snapshot. The five `pdf` states sum to `total`, as the API guarantees.
 */
export function block(overrides: Partial<SourceDocBlock> = {}): SourceDocBlock {
  return {
    total: 5681,
    cases: 2887,
    pdf: { redacted: 3201, withheld: 130, not_yet_redacted: 0, publisher_hosted: 2347, no_file: 3 },
    ...overrides,
  };
}

export function stats(): SourceDocStats {
  return {
    as_of: "2026-11-29T09:10:05+00:00",
    scopes: {
      published_cases: block(),
      archive: block({
        total: 378900,
        cases: null,
        pdf: { redacted: 24198, withheld: 132122, not_yet_redacted: 1, publisher_hosted: 4075, no_file: 218504 },
      }),
    },
  };
}
