// SPDX-License-Identifier: Hippocratic-3.0
import { describe, expect, it } from "vitest";

import { apiErrorStatus, isApiJsonGone, isCaseWithdrawnError, retryCaseQuery } from "./case-withdrawn";

const axiosError = (status: number, contentType: string) => ({
  response: { status, headers: { "content-type": contentType } },
});
// What services/jds-api.ts throws: the status as statusCode, axios error inside.
const jdsError = (status: number, contentType: string) =>
  Object.assign(new Error("API Error"), { statusCode: status, originalError: axiosError(status, contentType) });

describe("case-withdrawn", () => {
  it("reads the status from an axios error and from a JDSApiError", () => {
    expect(apiErrorStatus(axiosError(410, "application/json"))).toBe(410);
    expect(apiErrorStatus(jdsError(404, "application/json"))).toBe(404);
    expect(apiErrorStatus(Object.assign(new Error("x"), { statusCode: 503 }))).toBe(503);
    expect(apiErrorStatus(new Error("timeout of 4000ms exceeded"))).toBeUndefined();
    expect(apiErrorStatus(null)).toBeUndefined();
  });

  it("calls only the API's JSON 410 withdrawn", () => {
    expect(isCaseWithdrawnError(jdsError(410, "application/json"))).toBe(true);
    expect(isCaseWithdrawnError(jdsError(410, "text/html"))).toBe(false);
    expect(isCaseWithdrawnError(jdsError(404, "application/json"))).toBe(false);
    expect(isCaseWithdrawnError(new Error("network"))).toBe(false);
  });

  it("accepts only the API's own JSON 410 as gone", () => {
    expect(isApiJsonGone(jdsError(410, "application/json"))).toBe(true);
    expect(isApiJsonGone(axiosError(410, "application/problem+json"))).toBe(true);
    expect(isApiJsonGone(jdsError(410, "text/html; charset=utf-8"))).toBe(false);
    expect(isApiJsonGone(Object.assign(new Error("x"), { statusCode: 410 }))).toBe(false);
    expect(isApiJsonGone(jdsError(404, "application/json"))).toBe(false);
    // AxiosHeaders exposes get(); read through it when it is there.
    const viaGet = { response: { status: 410, headers: { get: () => "application/json" } } };
    expect(isApiJsonGone(viaGet)).toBe(true);
  });

  it("retries once, but never a 404 or 410", () => {
    expect(retryCaseQuery(0, jdsError(410, "application/json"))).toBe(false);
    expect(retryCaseQuery(0, jdsError(404, "application/json"))).toBe(false);
    expect(retryCaseQuery(0, jdsError(503, "text/html"))).toBe(true);
    expect(retryCaseQuery(1, jdsError(503, "text/html"))).toBe(false);
    expect(retryCaseQuery(0, new Error("timeout"))).toBe(true);
  });
});
