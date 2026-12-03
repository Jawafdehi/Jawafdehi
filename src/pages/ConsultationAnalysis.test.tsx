import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";

vi.mock("react-i18next", () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t, i18n: { language: "en" } }) };
});

// The page registers its strings on import; the mocked i18n above has no store.
vi.mock("@/i18n/lazy/consultations", () => ({}));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/services/consultations-api", () => ({ consultationsApi: api }));

import ConsultationAnalysis from "./ConsultationAnalysis";
import { ConsultationNav } from "@/components/consultations/ConsultationNav";

const SLUG = "mofa-nrn-amendment-2083";

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/consultations/:slug/jawafdehi-analysis" element={<ConsultationAnalysis />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockResolvedValue({ slug: SLUG, title_ne: "गैरआवासीय नेपाली सम्बन्धी विधेयक", title_en: "" });
});

describe("ConsultationAnalysis", () => {
  it("shows the overall score: 10 solved and 24 partial of 58 at a half point each", async () => {
    renderAt(`/consultations/${SLUG}/jawafdehi-analysis/`);
    expect(await screen.findByRole("heading", { level: 1, name: "consultations.analysis.title" })).toBeTruthy();
    expect(screen.getByText("38%")).toBeTruthy();
  });

  it("re-scores when the reader changes what a partial fix is worth", async () => {
    renderAt(`/consultations/${SLUG}/jawafdehi-analysis/`);
    await screen.findByText("38%");
    fireEvent.click(screen.getByRole("button", { name: "0.25" }));
    // (10 + 0.25 × 24) / 58 = 27.6%
    expect(screen.getByText("28%")).toBeTruthy();
    expect(screen.getByRole("button", { name: "0.25" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("drills down from a square to the exact problem the draft makes worse", async () => {
    renderAt(`/consultations/${SLUG}/jawafdehi-analysis/`);
    await screen.findByText("38%");
    const square = screen.getAllByRole("button", { name: /^NRN-17 / })[0];
    fireEvent.click(square);
    const panel = screen.getByRole("tooltip");
    expect(within(panel).getByText(/NRN कार्ड मात्र/)).toBeTruthy();
    expect(within(panel).getByText("consultations.analysis.outcomes.worse")).toBeTruthy();
    // Clause 3(8) of the draft rewrites 10(3), which removes card-holder heirs.
    expect(within(panel).getByText("consultations.analysis.touchedBy")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("lists every problem in a flow band", async () => {
    renderAt(`/consultations/${SLUG}/jawafdehi-analysis/`);
    await screen.findByText("38%");
    // Professional registration: 10 of its 11 problems go untouched.
    const band = screen.getByRole("button", {
      name: "Professional registration and licensing → consultations.analysis.outcomes.untouched: consultations.analysis.problemCount",
    });
    fireEvent.click(band);
    expect(within(screen.getByRole("tooltip")).getAllByRole("listitem").length).toBeGreaterThan(0);
  });

  it("links back to the draft for feedback, and marks itself current in the nav", async () => {
    renderAt(`/consultations/${SLUG}/jawafdehi-analysis/`);
    await screen.findByText("38%");
    const nav = screen.getByRole("navigation", { name: "consultations.nav.label" });
    expect(within(nav).getByRole("link", { name: /consultations\.nav\.draft/ }).getAttribute("href")).toBe(`/consultations/${SLUG}/`);
    expect(within(nav).getByRole("link", { name: /consultations\.nav\.analysis/ }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /consultations\.analysis\.feedbackCta/ }).getAttribute("href")).toBe(`/consultations/${SLUG}/`);
  });

  it("says so when a consultation has no analysis", async () => {
    renderAt("/consultations/some-other-draft/jawafdehi-analysis/");
    expect(await screen.findByText("consultations.analysis.notFound")).toBeTruthy();
  });
});

describe("ConsultationNav", () => {
  const renderNav = (slug: string) =>
    render(
      <MemoryRouter>
        <ConsultationNav slug={slug} current="draft" />
      </MemoryRouter>,
    );

  it("links the draft page to the analysis", () => {
    renderNav(SLUG);
    expect(screen.getByRole("link", { name: /consultations\.nav\.analysis/ }).getAttribute("href")).toBe(
      `/consultations/${SLUG}/jawafdehi-analysis/`,
    );
    expect(screen.getByRole("link", { name: /consultations\.nav\.draft/ }).getAttribute("aria-current")).toBe("page");
  });

  it("renders nothing for a consultation without an analysis", () => {
    const { container } = renderNav("some-other-draft");
    expect(container.innerHTML).toBe("");
  });
});

describe("ClauseMap", () => {
  it("focuses a clause on click and shows the problems it touches", async () => {
    renderAt(`/consultations/${SLUG}/jawafdehi-analysis/`);
    await screen.findByText("38%");
    const clause = document.querySelector('[data-drill="clause:B-17"]')!;
    fireEvent.pointerDown(clause);
    fireEvent.focus(clause);
    fireEvent.click(clause);
    const panel = screen.getByRole("tooltip");
    expect(within(panel).getAllByRole("listitem")).toHaveLength(5);
  });

  it("pins and filters from the keyboard: Enter on an SVG clause acts like a click", async () => {
    renderAt(`/consultations/${SLUG}/jawafdehi-analysis/`);
    await screen.findByText("38%");
    const clause = document.querySelector('[data-drill="clause:B-17"]')!;
    fireEvent.keyDown(clause, { key: "Enter" });
    expect(within(screen.getByRole("tooltip")).getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByRole("tooltip").textContent).toContain("consultations.analysis.closeHint");
  });
});
