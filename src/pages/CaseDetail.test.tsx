import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { QueryClient, QueryClientProvider, dehydrate, hydrate } from "@tanstack/react-query";
import type { CaseDetail as CaseDetailType } from "@/types/jds";

// Spy on useNavigate while keeping the rest of react-router-dom real (MemoryRouter,
// useParams, Link, Navigate) so the route param drives `id` as it does in the app.
const navigateSpy = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => navigateSpy };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback ?? key,
    i18n: { language: "en" },
  }),
}));

const getCaseById = vi.fn();
const getCaseByCourtRef = vi.fn();
vi.mock("@/services/jds-api", () => ({
  getCaseById: (...args: unknown[]) => getCaseById(...args),
  getCaseByCourtRef: (...args: unknown[]) => getCaseByCourtRef(...args),
}));

// Kept as a spy specifically so the fan-out regression test below can assert it
// is never called. The page no longer imports it; if it ever does again, that
// test fails rather than the page quietly reopening 255 connections per view.
const getEntityById = vi.fn();
vi.mock("@/services/api", () => ({ getEntityById: (...args: unknown[]) => getEntityById(...args) }));
const getCourtCase = vi.fn();
vi.mock("@/services/datalake-api", () => ({ getCourtCase: (...args: unknown[]) => getCourtCase(...args) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

// Stub the heavy presentational children so the test isolates the redirect logic.
vi.mock("@/components/FloatingShareSidebar", () => ({ FloatingShareSidebar: () => null }));
vi.mock("@/components/ReportCaseDialog", () => ({ ReportCaseDialog: () => null }));
vi.mock("@/components/DisqusComments", () => ({ DisqusComments: () => null }));
vi.mock("@/components/case-detail/case-detail-banner", () => ({ CaseDetailBanner: () => null }));
vi.mock("@/components/case-detail/case-contact-strip", () => ({ CaseContactStrip: () => null }));
vi.mock("@/components/case-detail/case-disclaimer-banner", () => ({ CaseDisclaimerBanner: () => null }));
// The three narrative sections render a marker carrying the `aiGenerated`
// prop, so the label wiring can be asserted without their real bodies.
type AiProps = { aiGenerated?: boolean };
vi.mock("@/components/case-detail/case-overview-section", () => ({
  CaseOverviewSection: ({ aiGenerated }: AiProps) => (
    <div data-testid="section-overview" data-ai={String(Boolean(aiGenerated))} />
  ),
}));
vi.mock("@/components/case-detail/case-section-jump-nav", () => ({ CaseSectionJumpNav: () => null }));
vi.mock("@/components/case-detail/missing-details-section", () => ({ MissingDetailsSection: () => null }));
vi.mock("@/components/case-detail/notes-section", () => ({ NotesSection: () => null }));
vi.mock("@/components/case-detail/case-timeline-section", () => ({
  CaseTimelineSection: ({ aiGenerated }: AiProps) => (
    <div data-testid="section-timeline" data-ai={String(Boolean(aiGenerated))} />
  ),
}));
vi.mock("@/components/case-detail/mobile-share-expander", () => ({ MobileShareExpander: () => null }));
vi.mock("@/components/case-detail/evidence-section", () => ({ EvidenceSection: () => null }));
vi.mock("@/components/case-detail/involved-parties-section", () => ({ InvolvedPartiesSection: () => null }));
vi.mock("@/components/case-detail/key-allegations-section", () => ({
  KeyAllegationsSection: ({ aiGenerated }: AiProps) => (
    <div data-testid="section-allegations" data-ai={String(Boolean(aiGenerated))} />
  ),
}));

import CaseDetail from "@/pages/CaseDetail";
import { publicCourtCaseQuery } from "@/queries/court-case";

const makeCase = (slug: string | null): CaseDetailType => ({
  id: 42,
  slug,
  case_type: "CORRUPTION",
  state: "PUBLISHED",
  title: "Test case",
  dates: { stages: [] },
  status: "ongoing",
  entities: [],
  tags: [],
  key_allegations: [],
  court_cases: [],
  bigo: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  description: "",
  timeline: [],
  evidence: [],
  notes: "",
  public_notes: "",
  authors: [],
  case_publish_date: null,
  public_edit_history: [],
  missing_details: null,
});

const renderAt = (
  routeSlug: string,
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) => {
  return render(
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/case/${routeSlug}`]}>
          <Routes>
            <Route path="/case/:id" element={<CaseDetail />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
};

beforeEach(() => {
  navigateSpy.mockReset();
  getCaseById.mockReset();
  getCaseByCourtRef.mockReset();
  getEntityById.mockReset();
  getCourtCase.mockReset();
});

describe("CaseDetail party identity (no per-entity fan-out)", () => {
  // The widest published case binds 255 parties. Each used to be its own
  // `GET /api/entities/<iri>`, and the API opens a Postgres connection per
  // request against a ceiling of 100 — that is what exhausted it and served
  // intermittent 500s for nine days (COE 2026-09-29). The detail payload now
  // carries `name`/`image`, so the page must not issue any of those requests.
  const withParties = (count: number): CaseDetailType => ({
    ...makeCase("wide-case"),
    entities: Array.from({ length: count }, (_, i) => ({
      nes_id: `https://jawafdehi.org/entity/person/party-${i}`,
      display_name: `Party ${i}`,
      entity_type: "Person",
      type: "accused",
      outcome: null,
      notes: "",
      name: { en: `Party ${i}`, ne: `पक्ष ${i}` },
      image: null,
    })),
  });

  it("issues no entity requests, however many parties the case binds", async () => {
    getCaseById.mockResolvedValue(withParties(255));

    renderAt("wide-case");

    await waitFor(() => expect(getCaseById).toHaveBeenCalled());
    expect(getEntityById).not.toHaveBeenCalled();
  });

  it("still issues none when the payload omits the identity fields", async () => {
    // A case object with no `name`/`image` — the list payload's shape, and what
    // a stale cache would hold. The page must degrade to `display_name` rather
    // than fall back to fetching, which would restore the fan-out exactly where
    // the data is thinnest.
    const noIdentity = withParties(40);
    noIdentity.entities = noIdentity.entities.map(
      ({ name: _name, image: _image, ...bind }) => bind,
    );
    getCaseById.mockResolvedValue(noIdentity);

    renderAt("wide-case");

    await waitFor(() => expect(getCaseById).toHaveBeenCalled());
    expect(getEntityById).not.toHaveBeenCalled();
  });
});

// The target is slash-terminated throughout: the page is pre-rendered to
// /case/<slug>/index.html, so the slashless form 307s, and the canonical the
// page emits names the slashed one. The address bar has to agree with both.
describe("CaseDetail canonical slug redirect (BB-38)", () => {
  it("replaces the URL with the canonical slug when the route slug is stale", async () => {
    // The API 301-redirects the old slug and fetch follows it, so the case that
    // comes back carries the canonical slug — here, different from the route.
    getCaseById.mockResolvedValue(makeCase("current-slug"));

    renderAt("old-slug");

    await waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith("/case/current-slug/", { replace: true }),
    );
    expect(getCaseById).toHaveBeenCalledWith("old-slug");
  });

  it("redirects a /case/<court-ref> URL to the canonical case slug", async () => {
    // Court-ref-style URLs (e.g. /case/081-CR-0116) resolve via getCaseByCourtRef;
    // the effect must replace the URL with the resolved case's canonical slug.
    // This covers the path the old court-ref-only <Navigate> block used to handle.
    getCaseByCourtRef.mockResolvedValue(makeCase("current-slug"));

    renderAt("081-CR-0116");

    await waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith("/case/current-slug/", { replace: true }),
    );
    expect(getCaseByCourtRef).toHaveBeenCalledWith("081-CR-0116");
    expect(getCaseById).not.toHaveBeenCalled();
  });

  it("does not redirect (no loop) when the route slug is already canonical", async () => {
    getCaseById.mockResolvedValue(makeCase("current-slug"));

    renderAt("current-slug");

    // Give the query time to resolve and any effect to run.
    await waitFor(() => expect(getCaseById).toHaveBeenCalledWith("current-slug"));
    await Promise.resolve();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it("does not redirect when the loaded case has no canonical slug", async () => {
    getCaseById.mockResolvedValue(makeCase(null));

    renderAt("42");

    await waitFor(() => expect(getCaseById).toHaveBeenCalledWith("42"));
    await Promise.resolve();
    expect(navigateSpy).not.toHaveBeenCalled();
  });
});

describe("CaseDetail stage dates (banner and sidebar in step)", () => {
  const withStages = (slug: string): CaseDetailType => ({
    ...makeCase(slug),
    dates: {
      stages: [
        { stage: "initial", start: "2021-10-02", end: "2023-06-09" },
        { stage: "appeal", start: "2023-07-11", notes: "मिसिल जलेको" },
      ],
    },
  });

  it("renders the same labelled stage rows in the sidebar as the banner does", async () => {
    // The banner is stubbed out in this suite, so every row found here comes
    // from the page's own metadata block — the two used to carry separate
    // copies of the date range and could drift.
    getCaseById.mockResolvedValue(withStages("stage-case"));

    const { container } = renderAt("stage-case");

    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-testid="case-stage-row"]').length,
      ).toBe(2),
    );
    const rows = container.querySelectorAll('[data-testid="case-stage-row"]');
    expect(rows[0].getAttribute("data-stage")).toBe("initial");
    expect(rows[1].getAttribute("data-stage")).toBe("appeal");
    expect(rows[1].getAttribute("data-pending")).toBe("true");
  });

  it("drops the single 'Case date' label from the sidebar too", async () => {
    getCaseById.mockResolvedValue(withStages("stage-case"));

    const { container } = renderAt("stage-case");

    await waitFor(() =>
      expect(container.textContent).toContain("caseDetail.stages.initial"),
    );
    expect(container.textContent).not.toContain("caseDetail.period");
  });

  it("explains a pending stage in the sidebar with its public note", async () => {
    getCaseById.mockResolvedValue(withStages("stage-case"));

    const { container } = renderAt("stage-case");

    await waitFor(() =>
      expect(container.textContent).toContain("मिसिल जलेको"),
    );
  });
});

describe("CaseDetail AI-generated labels", () => {
  const withTimeline = (extra: Partial<CaseDetailType> = {}): CaseDetailType => ({
    ...makeCase("ai-case"),
    timeline: [{ date: "2024-03-12", title: "Charge sheet filed", description: "" }],
    description: "विशेष अदालतमा आरोपपत्र दायर।",
    key_allegations: ["सरकारी रकम हिनामिना"],
    ...extra,
  });
  const aiFlags = (container: HTMLElement) =>
    Object.fromEntries(
      ["overview", "allegations", "timeline"].map((name) => [
        name,
        container.querySelector(`[data-testid="section-${name}"]`)?.getAttribute("data-ai"),
      ]),
    );

  it("labels exactly the sections the case lists", async () => {
    getCaseById.mockResolvedValue(
      withTimeline({ ai_generated_sections: ["description", "timeline"] }),
    );

    const { container } = renderAt("ai-case");

    await waitFor(() =>
      expect(container.querySelector('[data-testid="section-overview"]')).not.toBeNull(),
    );
    expect(aiFlags(container)).toEqual({
      overview: "true",
      allegations: "false",
      timeline: "true",
    });
  });

  it("labels nothing when the list is empty", async () => {
    getCaseById.mockResolvedValue(withTimeline({ ai_generated_sections: [] }));

    const { container } = renderAt("ai-case");

    await waitFor(() =>
      expect(container.querySelector('[data-testid="section-overview"]')).not.toBeNull(),
    );
    expect(aiFlags(container)).toEqual({
      overview: "false",
      allegations: "false",
      timeline: "false",
    });
  });

  it("labels nothing when the payload predates the field", async () => {
    getCaseById.mockResolvedValue(withTimeline());

    const { container } = renderAt("ai-case");

    await waitFor(() =>
      expect(container.querySelector('[data-testid="section-overview"]')).not.toBeNull(),
    );
    expect(aiFlags(container)).toEqual({
      overview: "false",
      allegations: "false",
      timeline: "false",
    });
  });
});

describe("CaseDetail empty sections", () => {
  // Most CIAA-sourced cases have no curated allegations yet. Rendering the
  // heading over "उपलब्ध छैन" put the same empty block on ~70% of case pages.
  const sectionIds = (container: HTMLElement) =>
    ["allegations", "overview"].filter(
      (name) => container.querySelector(`[data-testid="section-${name}"]`) !== null,
    );

  it("leaves out an allegations section and an overview with nothing in them", async () => {
    getCaseById.mockResolvedValue({
      ...makeCase("thin-case"),
      key_allegations: ["", "  "],
      description: "",
      timeline: [{ date: "2024-03-12", title: "Charge sheet filed", description: "" }],
    });

    const { container } = renderAt("thin-case");

    await waitFor(() => expect(container.querySelector('[data-testid="section-timeline"]')).not.toBeNull());
    expect(sectionIds(container)).toEqual([]);
  });

  it("renders them when they have content", async () => {
    getCaseById.mockResolvedValue({
      ...makeCase("full-case"),
      key_allegations: ["सरकारी रकम हिनामिना"],
      description: "विशेष अदालतमा आरोपपत्र दायर।",
    });

    const { container } = renderAt("full-case");

    await waitFor(() => expect(container.querySelector('[data-testid="section-overview"]')).not.toBeNull());
    expect(sectionIds(container)).toEqual(["allegations", "overview"]);
  });
});

// A withdrawn case (published once, then closed) answers 410. The reader gets
// a short "withdrawn" message, not the generic "could not load" or "not found".
describe("CaseDetail withdrawn case (API 410)", () => {
  const apiError = (status: number, contentType = "application/json") =>
    Object.assign(new Error(`API Error: ${status}`), {
      statusCode: status,
      originalError: { response: { status, headers: { "content-type": contentType } } },
    });

  it("shows the withdrawn message for a 410, without retrying", async () => {
    getCaseById.mockRejectedValue(apiError(410));

    const { findByText, queryByText } = renderAt("withdrawn-case");

    expect(await findByText("This case has been withdrawn")).toBeTruthy();
    expect(
      queryByText("It was removed from the public archive. Search the archive for related cases."),
    ).toBeTruthy();
    expect(queryByText("caseDetail.failedToLoad")).toBeNull();
    expect(queryByText("caseDetail.notFound")).toBeNull();
    expect(getCaseById).toHaveBeenCalledTimes(1);
  });

  it("does not call a non-JSON 410 (not the API's answer) withdrawn", async () => {
    getCaseById.mockRejectedValue(apiError(410, "text/html"));

    const { findByText, queryByText } = renderAt("proxied-case");

    expect(await findByText("caseDetail.failedToLoad")).toBeTruthy();
    expect(queryByText("This case has been withdrawn")).toBeNull();
  });

  it("keeps the could-not-load message for a 500", async () => {
    getCaseById.mockRejectedValue(apiError(500));

    const { findByText, queryByText } = renderAt("broken-case");

    expect(await findByText("caseDetail.failedToLoad", {}, { timeout: 4000 })).toBeTruthy();
    expect(queryByText("This case has been withdrawn")).toBeNull();
  });
});

// The printed page once listed petitioners under "Accused" when nobody was.
describe("CaseDetail printed party list", () => {
  it.each([
    ["accused", "caseDetail.relationTypes.accused:"],
    ["petitioner", "caseDetail.partiesInvolved:"],
  ])("labels a case whose only party is %s", async (type, label) => {
    getCaseById.mockResolvedValue({
      ...makeCase("print-case"),
      entities: [{ nes_id: null, display_name: "Sita Sharma", type, outcome: null, notes: "" }],
    });

    const { findByText } = renderAt("print-case");

    const row = (await findByText("Sita Sharma")).closest("div.items-start");
    expect(row?.firstElementChild?.textContent).toBe(label);
  });
});

// The server embeds the case in the page. When that copy is older than the
// stale time, the page asks the API again while the reader is already reading.
describe("CaseDetail failed refresh of a case already on screen", () => {
  const apiError = (status: number) =>
    Object.assign(new Error(`API Error: ${status}`), {
      statusCode: status,
      originalError: { response: { status, headers: { "content-type": "application/json" } } },
    });
  const renderStale = () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["case", "seeded"], { ...makeCase("seeded"), description: "Text" }, { updatedAt: 1 });
    return { queryClient, ...renderAt("seeded", queryClient) };
  };
  const status = (queryClient: QueryClient) => queryClient.getQueryState(["case", "seeded"])?.status;

  it.each([429, 503])("keeps the case after a %i", async (code) => {
    getCaseById.mockRejectedValue(apiError(code));
    const { queryClient, queryByTestId, queryByText } = renderStale();

    await waitFor(() => expect(status(queryClient)).toBe("error"), { timeout: 4000 });
    expect(queryByTestId("section-overview")).not.toBeNull();
    expect(queryByText("caseDetail.failedToLoad")).toBeNull();
  });

  it("removes a withdrawn case, and a later 429 does not bring it back", async () => {
    getCaseById.mockRejectedValue(apiError(410));
    const { queryClient, findByText, queryByTestId } = renderStale();

    expect(await findByText("This case has been withdrawn")).toBeTruthy();
    expect(queryByTestId("section-overview")).toBeNull();
    await waitFor(() => expect(document.title).toBe("Jawafdehi"));

    getCaseById.mockRejectedValue(apiError(429));
    await queryClient.refetchQueries({ queryKey: ["case", "seeded"] });
    expect(await findByText("caseDetail.failedToLoad")).toBeTruthy();
    expect(queryByTestId("section-overview")).toBeNull();
  });
});

describe("CaseDetail court case for a reader without the human check", () => {
  const ID = "https://jawafdehi.org/courtcase/special/099-cr-9001";
  const full = {
    case_number: "099-CR-9001", court_identifier: "special", case_type: "भ्रष्टाचार", case_status: null,
    registration_date_ad: "2019-08-27", registration_date_bs: "2076-05-10", verdict_date_ad: null, verdict_date_bs: null,
    plaintiff: "नेपाल सरकार", defendant: "राम बहादुर", names_public: false,
  };

  /** The page as the server sends it, opened with the browser's own query settings (entry-client). */
  const open = async () => {
    const server = new QueryClient();
    server.setQueryData(["case", "ram-case"], { ...makeCase("ram-case"), court_cases: [ID] });
    getCourtCase.mockResolvedValueOnce(full);
    await server.prefetchQuery(publicCourtCaseQuery(ID));
    getCourtCase.mockClear();
    const browser = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60 * 1000, retry: 1 } } });
    hydrate(browser, JSON.parse(JSON.stringify(dehydrate(server))));
    return { browser, ...renderAt("ram-case", browser) };
  };

  it("keeps the short version when the API refuses the full record", async () => {
    getCourtCase.mockRejectedValue(Object.assign(new Error("API Error: pass_required"), { statusCode: 403 }));
    const { browser, findByText, queryByText } = await open();

    await waitFor(() => expect(browser.getQueryState(["court-case", ID])?.status).toBe("error"));
    expect(getCourtCase).toHaveBeenCalledTimes(1);
    expect(await findByText("भ्रष्टाचार")).toBeTruthy();
    expect(queryByText("Court case details unavailable.")).toBeNull();
    expect(queryByText("राम बहादुर")).toBeNull();
  });

  it("shows the full record when the API gives it", async () => {
    getCourtCase.mockResolvedValue(full);
    const { browser, findByText, unmount } = await open();
    expect(await findByText("राम बहादुर")).toBeTruthy();
    // Coming back to the page does not ask for it again.
    unmount();
    const again = renderAt("ram-case", browser);
    expect(await again.findByText("राम बहादुर")).toBeTruthy();
    expect(getCourtCase).toHaveBeenCalledTimes(1);
  });
});
