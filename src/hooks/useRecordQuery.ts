// SPDX-License-Identifier: Hippocratic-3.0
import { useEffect } from "react";
import { useQuery, useQueryClient, type QueryKey, type UseQueryOptions } from "@tanstack/react-query";

import { apiErrorStatus } from "@/lib/case-withdrawn";

/**
 * Whether a failed refresh says nothing about the record itself: no answer at
 * all, a timeout, a rate limit or a server error. Any other status (404, 410,
 * 403, ...) is an answer about the record.
 */
function isTemporary(error: unknown): boolean {
  const status = apiErrorStatus(error);
  return status === undefined || status === 408 || status === 429 || status >= 500;
}

/**
 * useQuery for a public record. React Query reports `isError` AND keeps the old
 * `data` when a background refresh fails, so a page testing `isError` first
 * replaces a record the reader is reading with an error. Here:
 *
 *  - a temporary failure with data on hand is no error: the record stays;
 *  - when the API says the record is gone or not public, `data` is undefined at
 *    once, and is dropped from the cache, so a temporary failure on a later
 *    refresh cannot bring the record back.
 */
export function useRecordQuery<T, K extends QueryKey>(options: UseQueryOptions<T, Error, T, K>) {
  const { data, error, isError, isLoading } = useQuery(options);
  const queryClient = useQueryClient();
  const refused = isError && !isTemporary(error);
  const drop = refused && data !== undefined;

  const { queryKey } = options;
  useEffect(() => {
    if (drop) queryClient.getQueryCache().find({ queryKey, exact: true })?.setState({ data: undefined });
  }, [drop, queryClient, queryKey]);

  return {
    data: refused ? undefined : data,
    error,
    isError: isError && (refused || data === undefined),
    isLoading,
  };
}
