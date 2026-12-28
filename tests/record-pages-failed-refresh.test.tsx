// SPDX-License-Identifier: Hippocratic-3.0
// A record already on screen survives a failed refresh (429, 503), and
// disappears, head included, when the API says it is gone or not public.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) => (typeof fallback === "string" ? fallback : key),
    i18n: { language: "en" },
  }),
}));

import { http } from "@/services/http";
import CourtCaseProfile from "@/pages/CourtCaseProfile";
import EntityRecordProfile from "@/pages/EntityRecordProfile";
import MaterialProfile from "@/pages/MaterialProfile";
import SeriesDetail from "@/pages/SeriesDetail";

const NAME = "Sagarmatha Nirman Sewa";
const pages: Array<[string, string, string, ReactElement, readonly unknown[], unknown]> = [
  ["entity", "/entity/*", "/entity/organization/sagarmatha", <EntityRecordProfile />,
    ["entity-record", "organization/sagarmatha"],
    { "@id": "https://jawafdehi.org/entity/organization/sagarmatha", "@type": "Organization", name: { en: NAME, ne: "" } }],
  ["material", "/material/*", "/material/ag/1", <MaterialProfile />, ["datalake-material", "ag/1"],
    { "@id": "https://jawafdehi.org/material/ag/1", "@type": "CreativeWork", name: { en: NAME, ne: "" } }],
  ["court case", "/courtcase/*", "/courtcase/special/071-cr-0232", <CourtCaseProfile />,
    ["datalake-courtcase", "special", "071-cr-0232"],
    { case_number: "071-CR-0232", court_identifier: "special", case_type: NAME, entities: [], hearings: [] }],
  ["series", "/series/:slug", "/series/sagarmatha", <SeriesDetail />, ["series", "sagarmatha"],
    {
      slug: "sagarmatha", iri: "https://jawafdehi.org/series/sagarmatha", title: { en: NAME, ne: NAME }, summary: { en: "", ne: "" },
      members: [], court_cases: [], timeline: [], accused: [], sources: [],
      totals: { member_count: 0, court_case_count: 0, court_count: 0, bigo_max: null, accused_count: 0, status_counts: {} },
    }],
];

let answer = 0;
const get = vi.spyOn(http, "get");
beforeEach(() => {
  get.mockImplementation(async () => {
    throw Object.assign(new Error(`HTTP ${answer}`), {
      isAxiosError: true,
      response: { status: answer, data: {}, headers: { "content-type": "application/json" } },
    });
  });
});

describe.each(pages)("%s page", (_name, route, path, element, queryKey, record) => {
  const open = async (code: number, seeded = true) => {
    answer = code;
    const client = new QueryClient();
    if (seeded) client.setQueryData(queryKey, record, { updatedAt: 1 });
    render(
      <HelmetProvider>
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[path]}>
            <Routes><Route path={route} element={element} /></Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </HelmetProvider>,
    );
    // Settled: the refresh was made and its answer handled.
    await waitFor(() => {
      const state = client.getQueryState(queryKey);
      expect((state?.errorUpdateCount ?? 0) + (state?.dataUpdateCount ?? 0)).toBeGreaterThan(seeded ? 1 : 0);
      expect(state?.fetchStatus).toBe("idle");
    });
  };

  it.each([429, 503])("keeps the record after a %i", async (code) => {
    await open(code);
    expect(document.body.textContent).toContain(NAME);
  });

  it.each([403, 404, 410])("removes the record after a %i", async (code) => {
    await open(code);
    await waitFor(() => expect(document.body.textContent).not.toContain(NAME));
    await waitFor(() => expect(document.head.innerHTML).not.toContain(NAME));
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  });

  it("shows the error when there is no record to show", async () => {
    await open(503, false);
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(document.body.textContent).not.toContain(NAME);
  });
});
