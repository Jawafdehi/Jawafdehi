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
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/services/public-oidc", () => ({ publicSignInEnabled: () => true, signInPublic: vi.fn() }));

const api = vi.hoisted(() => ({
  get: vi.fn(),
  comments: vi.fn(),
  createComment: vi.fn(),
  supports: vi.fn(),
  support: vi.fn(),
  unsupport: vi.fn(),
}));
vi.mock("@/services/consultations-api", () => ({ consultationsApi: api }));

// Radix Checkbox measures itself; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import ConsultationIssues from "./ConsultationIssues";

/** Opens a group by clicking its header (groups start collapsed). */
function expand(name: RegExp) {
  const heading = screen.getByRole("heading", { level: 2, name });
  fireEvent.click(within(heading).getByRole("button"));
}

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
    sections: [
      { anchor: "3", comment_count: 2 },
      { anchor: "3.8", comment_count: 1 },
    ],
    document_comment_count: 4,
    issue_count: 4,
    issue_counts: { "NRN-17": 3, "": 1 },
  });
  api.supports.mockResolvedValue({ counts: { "NRN-17": 5, "issue-1": 2 }, mine: ["NRN-17"] });
  api.support.mockImplementation(async (_slug: string, target: string) => ({ target, count: 1, supported: true }));
  api.unsupport.mockImplementation(async (_slug: string, target: string) => ({ target, count: 4, supported: false }));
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

  it("collapses each group, with its count and what the draft does to its issues", async () => {
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    const heading = screen.getByRole("heading", { level: 2, name: /Property, land and inheritance/ });
    const toggle = within(heading).getByRole("button");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    const panel = document.getElementById(toggle.getAttribute("aria-controls") as string) as HTMLElement;
    expect(panel.hidden).toBe(true);
    // Every group shows the four outcomes in its header.
    const section = heading.closest("section") as HTMLElement;
    const counts = within(section).getByRole("list", { name: "consultations.issues.outcomeCounts" });
    expect(within(counts).getAllByRole("listitem")).toHaveLength(4);
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hidden).toBe(false);
  });

  it("opens every group when filtering, and expand/collapse all toggles them", async () => {
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    const toggles = () => screen.getAllByRole("button", { expanded: false });
    expect(toggles().length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "consultations.issues.expandAll" }));
    expect(screen.queryAllByRole("button", { expanded: false })).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "consultations.issues.collapseAll" }));
    expect(screen.queryAllByRole("button", { expanded: true })).toHaveLength(0);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "bank" } });
    expect(screen.queryAllByRole("button", { expanded: false })).toHaveLength(0);
  });

  it("adds an issue to a group from a side panel, with the group chosen", async () => {
    renderPage();
    await screen.findByText("सहकारीमा खाता खोल्न पाइँदैन");
    const heading = screen.getByRole("heading", { level: 2, name: /Property, land and inheritance/ });
    const section = heading.closest("section") as HTMLElement;
    fireEvent.click(within(section).getByRole("button", { name: /consultations.issues.addToCategory/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Property, land and inheritance", { selector: "p" })).toBeTruthy();
    const topic = within(dialog).getByLabelText("consultations.issues.form.category") as HTMLSelectElement;
    expect(topic.selectedOptions[0].textContent).toMatch(/Property, land and inheritance/);
    // The page's own "add an issue that's missing" form is still there too.
    expect(screen.getAllByRole("form", { name: "consultations.issues.form.label", hidden: true })).toHaveLength(2);
  });

  it("shows how many people raised the same issue, and links its clause into the draft", async () => {
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    expand(/Property, land and inheritance/);
    const card = document.getElementById("NRN-17") as HTMLElement;
    expect(within(card).getByText("consultations.issues.raisedBy")).toBeTruthy();
    const links = within(card).getAllByRole("link", { name: "consultations.issues.clauseDraft" });
    expect(links.some((a) => a.getAttribute("href")?.includes("#s-3.8"))).toBe(true);
    // Each clause also links the law it amends, in the archive, in a new tab.
    const laws = within(card).getAllByRole("link", { name: "consultations.issues.clauseTarget" });
    expect(laws.map((a) => a.getAttribute("href"))).toEqual([
      "/material/legal_corpus/lawcommission-12591",
      "/material/legal_corpus/lawcommission-13455",
    ]);
    expect(laws.every((a) => a.getAttribute("target") === "_blank" && a.getAttribute("rel")?.includes("noopener"))).toBe(true);
  });

  it("links each law named in an issue's text to its copy in the archive", async () => {
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    expand(/Employment, teaching and expertise/);
    const labour = within(document.getElementById("NRN-35") as HTMLElement).getAllByRole("link", { name: "श्रम ऐन" });
    expect(labour[0].getAttribute("href")).toBe("/material/legal_corpus/lawcommission-13309");
    // The motor vehicles act (a law left unlinked when it has no archive copy is covered in issues.test.ts).
    expand(/Identity and basic services/);
    const motor = within(document.getElementById("NRN-04") as HTMLElement).getAllByRole("link", { name: "सवारी ऐन" });
    expect(motor.every((a) => a.getAttribute("href") === "/material/legal_corpus/lawcommission-13303")).toBe(true);
  });

  it("gathers the laws an issue touches into one box, each law once, by its full name", async () => {
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    expand(/Identity and basic services/);
    const nrn04 = document.getElementById("NRN-04") as HTMLElement;
    expect(within(nrn04).getByText("consultations.issues.lawsTouched")).toBeTruthy();
    const full = within(nrn04).getAllByRole("link", { name: "सवारी तथा यातायात व्यवस्था ऐन, २०४९" });
    expect(full).toHaveLength(1);
    expect(full[0].getAttribute("href")).toBe("/material/legal_corpus/lawcommission-13303");
    expect(full[0].getAttribute("target")).toBe("_blank");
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
    expand(/Property, land and inheritance/);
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

  it("shows how many have taken part: comments on the draft, public issues, thumbs-up", async () => {
    renderPage();
    await screen.findByText("सहकारीमा खाता खोल्न पाइँदैन");
    const stats = await screen.findByTestId("participation");
    const text = stats.textContent ?? "";
    expect(text).toContain("consultations.participation.comments");
    expect(text).toContain("consultations.participation.issues");
    expect(text).toContain("consultations.participation.supports");
  });

  it("gives and takes back a thumbs-up on a listed problem and on a public issue", async () => {
    renderPage();
    await screen.findByText("सहकारीमा खाता खोल्न पाइँदैन");
    expand(/Property, land and inheritance/);
    const card = document.getElementById("NRN-17") as HTMLElement;
    const mine = await within(card).findByRole("button", { pressed: true });
    expect(mine.textContent).toContain("5");
    fireEvent.click(mine);
    await vi.waitFor(() => expect(api.unsupport).toHaveBeenCalledWith(SLUG, "NRN-17", expect.any(String)));
    // Flips at once, then settles on the API's count.
    expect(await within(card).findByRole("button", { pressed: false })).toBeTruthy();

    const publicIssue = screen.getByTestId("public-issue");
    const button = within(publicIssue).getByRole("button", { pressed: false });
    expect(button.textContent).toContain("2");
    fireEvent.click(button);
    await vi.waitFor(() => expect(api.support).toHaveBeenCalledWith(SLUG, "issue-1", expect.any(String)));
    expect(await within(publicIssue).findByRole("button", { pressed: true })).toBeTruthy();
  });

  it("puts the thumbs-up back if the call fails", async () => {
    api.support.mockRejectedValueOnce(new Error("network"));
    renderPage();
    await screen.findByText("सहकारीमा खाता खोल्न पाइँदैन");
    const publicIssue = screen.getByTestId("public-issue");
    fireEvent.click(await within(publicIssue).findByRole("button", { pressed: false }));
    await vi.waitFor(() => expect(api.support).toHaveBeenCalled());
    expect(await within(publicIssue).findByRole("button", { pressed: false })).toBeTruthy();
    expect(within(publicIssue).getByRole("button").textContent).toContain("2");
  });

  it("shows the count but no button to press once the consultation is closed", async () => {
    const open = await api.get(SLUG);
    api.get.mockReset().mockResolvedValue({ ...open, status: "closed" });
    renderPage();
    await screen.findByText("सहकारीमा खाता खोल्न पाइँदैन");
    const publicIssue = screen.getByTestId("public-issue");
    await vi.waitFor(() => expect(within(publicIssue).getByRole("button").hasAttribute("disabled")).toBe(true));
  });
});
