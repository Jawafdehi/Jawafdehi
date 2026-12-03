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
vi.mock("@/hooks/use-public-user", () => ({
  usePublicUser: () => ({ user: null, token: async () => null, signOut: async () => undefined }),
}));
vi.mock("@/services/public-oidc", () => ({ publicSignInEnabled: () => true, signInPublic: vi.fn() }));

const api = vi.hoisted(() => ({ get: vi.fn(), comments: vi.fn(), createComment: vi.fn() }));
vi.mock("@/services/consultations-api", () => ({ consultationsApi: api }));

// Radix Checkbox measures itself; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import ConsultationIssues from "./ConsultationIssues";

const SLUG = "mofa-nrn-amendment-2083";

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/consultations/${SLUG}/issues/`]}>
        <Routes>
          <Route path="/consultations/:slug/issues" element={<ConsultationIssues />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockResolvedValue({
    slug: SLUG,
    title_ne: "गैरआवासीय नेपाली सम्बन्धी विधेयक",
    title_en: "",
    status: "open",
    allow_signed_out_comments: true,
    sections: [{ anchor: "3" }, { anchor: "3.8" }],
    issue_counts: { "NRN-17": 3, "": 1 },
  });
  api.comments.mockResolvedValue([
    {
      id: 1,
      kind: "issue",
      section: null,
      title: "सहकारीमा खाता खोल्न पाइँदैन",
      category: "G-02",
      affected: "nrn_citizen",
      problem_code: "",
      display_name: "राम थापा",
      anonymous: false,
      country: "",
      suggestion: "सहकारीले NRN नागरिकता मान्दैन।",
      justification: "",
      status: "approved",
      created_at: "2026-12-03T10:00:00Z",
      mine: false,
    },
  ]);
});

describe("ConsultationIssues", () => {
  it("lists all 58 issues by group, and asks the API for issues, not comments", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "consultations.issues.title" })).toBeTruthy();
    expect(document.querySelectorAll("li[id^='NRN-']")).toHaveLength(58);
    expect(screen.getByRole("heading", { level: 2, name: /Property, land and inheritance/ })).toBeTruthy();
    expect(api.comments).toHaveBeenCalledWith(SLUG, undefined, null, "issue");
  });

  it("filters by outcome", async () => {
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(screen.getByRole("button", { name: /consultations.analysis.outcomes.worse/ }));
    const items = document.querySelectorAll("li[id^='NRN-']");
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe("NRN-17");
  });

  it("shows how many people raised the same issue, and links its clause into the draft", async () => {
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    const card = document.getElementById("NRN-17") as HTMLElement;
    expect(within(card).getByText("consultations.issues.raisedBy")).toBeTruthy();
    const links = within(card).getAllByRole("link", { name: "consultations.issues.clauseRef" });
    expect(links.some((a) => a.getAttribute("href")?.includes("#s-3.8"))).toBe(true);
  });

  it("lists what the public raised and offers the form while the consultation is open", async () => {
    renderPage();
    expect(await screen.findByText("सहकारीमा खाता खोल्न पाइँदैन")).toBeTruthy();
    expect(screen.getAllByTestId("public-issue")).toHaveLength(1);
    expect(await screen.findByRole("form", { name: "consultations.issues.form.label" })).toBeTruthy();
  });

  it("says the public list failed, with a retry, instead of claiming there are none", async () => {
    api.comments.mockRejectedValueOnce(new Error("network"));
    renderPage();
    expect(await screen.findByText("consultations.issues.publicFailed")).toBeTruthy();
    expect(screen.queryByText("consultations.issues.publicEmpty")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "consultations.admin.retry" }));
    expect(await screen.findByText("सहकारीमा खाता खोल्न पाइँदैन")).toBeTruthy();
  });

  it("survives a malformed fragment", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[`/consultations/${SLUG}/issues/#%`]}>
          <Routes>
            <Route path="/consultations/:slug/issues" element={<ConsultationIssues />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("heading", { level: 1, name: "consultations.issues.title" })).toBeTruthy();
  });

  it("keeps 'add an issue' and the issue codes on this page despite <base href=\"/\">", async () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    const cta = screen.getByRole("link", { name: /consultations.issues.addCta/ });
    // Never a bare "#add-an-issue", which the <base> tag would send to the homepage.
    expect(cta.getAttribute("href")).toBe(`/consultations/${SLUG}/issues/#add-an-issue`);
    fireEvent.click(cta);
    expect(scrolled).toContain("add-an-issue");
    // Clicking again, with the hash already set, still scrolls.
    fireEvent.click(cta);
    expect(scrolled.filter((id) => id === "add-an-issue")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "NRN-17" }).getAttribute("href")).toBe(
      `/consultations/${SLUG}/issues/#NRN-17`,
    );
  });

  it("scrolls to the issue a link arrives at, once", async () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[`/consultations/${SLUG}/issues/#NRN-17`]}>
          <Routes>
            <Route path="/consultations/:slug/issues" element={<ConsultationIssues />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByRole("heading", { level: 1 });
    await screen.findByText("सहकारीमा खाता खोल्न पाइँदैन");
    expect(scrolled).toEqual(["NRN-17"]);
    // A click on the page afterwards scrolls once, not again via the arrival effect.
    fireEvent.click(screen.getByRole("link", { name: /consultations.issues.addCta/ }));
    expect(scrolled).toEqual(["NRN-17", "add-an-issue"]);
  });
});
