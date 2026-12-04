import {
  addDays,
  casesInWeek,
  hasCaseBefore,
  nextPageNumber,
  PAGE_SIZE,
  WEEK_PREVIEW_ROWS,
  type WeekRange,
  type WeekSlice,
} from "@/lib/new-cases";
import { getCases } from "@/services/jds-api";
import type { Case, PaginatedCaseList } from "@/types/jds";

const ORDERING = "-case_publish_date";
const STALE_TIME = 5 * 60 * 1000;

function weekParams(week: WeekRange) {
  return { ordering: ORDERING, published_after: week.start, published_before: week.end };
}

/**
 * One week on /new-cases: its case count and its first rows, in one small
 * request. The page fires one per week, all at once, and draws each week the
 * moment its own answer lands, so the first cases show after one round trip
 * instead of after the whole window has been paged through.
 *
 * Rows are filtered to the week here too, so an API that ignored the date
 * bounds could not put a case under the wrong heading.
 */
export function newCasesWeekQuery(week: WeekRange) {
  return {
    queryKey: ["new-cases-week", week.start, week.end] as const,
    queryFn: async (): Promise<WeekSlice<Case>> => {
      const response = await getCases({ ...weekParams(week), page_size: WEEK_PREVIEW_ROWS });
      return { count: response.count ?? 0, cases: casesInWeek(response.results ?? [], week) };
    },
    staleTime: STALE_TIME,
  };
}

/** Every case in one week, a page at a time: only once a reader opens the week. */
export function newCasesWeekPagesQuery(week: WeekRange) {
  return {
    queryKey: ["new-cases-week-pages", week.start, week.end] as const,
    queryFn: ({ pageParam }: { pageParam: number }): Promise<PaginatedCaseList> =>
      getCases({ ...weekParams(week), page_size: PAGE_SIZE, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last: PaginatedCaseList) => nextPageNumber(last.next) ?? undefined,
    staleTime: STALE_TIME,
  };
}

/** Whether anything was published before `cutoff`: decides "show older weeks". */
export function olderCasesQuery(cutoff: string) {
  return {
    queryKey: ["new-cases-older", cutoff] as const,
    queryFn: () =>
      getCases({ ordering: ORDERING, published_before: addDays(cutoff, -1), page_size: 1 }).then((response) =>
        hasCaseBefore(response, cutoff),
      ),
    staleTime: STALE_TIME,
  };
}
