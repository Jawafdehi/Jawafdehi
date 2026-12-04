// SPDX-License-Identifier: Hippocratic-3.0
// A withdrawn case: one that was published and then closed. The API answers
// `GET /api/cases/<slug>/` for it with 410 Gone and a JSON body
// (`{"detail": "...", "code": "case_withdrawn"}`), where a slug that never
// existed gets 404. The site passes the difference on: 410 Gone (noindex,
// no-store) instead of 404, and a "withdrawn" message instead of "not found".

interface ErrorResponse {
  status?: unknown;
  headers?: unknown;
}

/**
 * The axios response behind an error, if any. A JDSApiError
 * (services/jds-api.ts) keeps only `statusCode`, but carries the axios error
 * as `originalError`.
 */
function responseOf(error: unknown): ErrorResponse | undefined {
  const e = error as { response?: ErrorResponse; originalError?: { response?: ErrorResponse } } | null;
  return e?.response ?? e?.originalError?.response;
}

/** The HTTP status an API call failed with, or undefined when it never answered. */
export function apiErrorStatus(error: unknown): number | undefined {
  const status = responseOf(error)?.status ?? (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === "number" ? status : undefined;
}


/**
 * True when the error is the API's own JSON 410. Only that one is an answer
 * about the case: anything else answering 410 with HTML (a proxy, an error
 * page) must not turn the URL into a noindexed "gone".
 */
export function isApiJsonGone(error: unknown): boolean {
  if (apiErrorStatus(error) !== 410) return false;
  const headers = responseOf(error)?.headers as
    | { get?: (name: string) => unknown; [name: string]: unknown }
    | undefined;
  if (!headers) return false;
  const contentType =
    typeof headers.get === "function" ? headers.get("content-type") : headers["content-type"];
  return String(contentType ?? "").includes("json");
}

/**
 * True when a case request failed because the case was withdrawn: the API's
 * JSON 410, the same test the edge and the meta fallback apply, so the page
 * never says "withdrawn" where the server did not answer 410 for it.
 */
export function isCaseWithdrawnError(error: unknown): boolean {
  return isApiJsonGone(error);
}

/**
 * React Query `retry` for the case page: one retry (the app default), but never
 * for a positive answer. A 404 or 410 will not change on a second ask, and
 * retrying only delays the message.
 */
export function retryCaseQuery(failureCount: number, error: unknown): boolean {
  const status = apiErrorStatus(error);
  if (status === 404 || status === 410) return false;
  return failureCount < 1;
}
