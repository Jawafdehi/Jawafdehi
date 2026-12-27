import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import type { CaseDetail } from "@/types/jds";
import { CaseDetailBanner } from "@/components/case-detail/case-detail-banner";

// Passthrough translations so assertions don't depend on i18n resources
// (mirrors case-overview-section.test.tsx). t() returns its fallback or the key.
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) =>
      typeof fallback === "string" ? fallback : key,
    i18n: { language: "en" },
  }),
}));

const SHORT_DESC = "A concise one-line summary of what this case is about.";

const TEST_BANNER = {
  src: "https://cdn.jawafdehi.org/case-images/test-banner.webp",
  srcset: "https://cdn.jawafdehi.org/case-images/test-banner-400.webp 400w",
  width: 1400,
  height: 788,
  alt: "Test case banner",
};

const makeCase = (overrides: Partial<CaseDetail> = {}): CaseDetail => ({
  id: 7,
  slug: "test-case",
  case_type: "CORRUPTION",
  state: "PUBLISHED",
  title: "Test case title",
  short_description: SHORT_DESC,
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
  ...overrides,
});

const renderBanner = (caseData: CaseDetail) =>
  render(
    <MemoryRouter>
      <CaseDetailBanner caseData={caseData} resolvedEntities={{}} />
    </MemoryRouter>,
  );

describe("CaseDetailBanner short_description deck (#6)", () => {
  it("puts the actions in the hero and all three contributors in the record's byline column", () => {
    const authors = Array.from({ length: 3 }, (_, index) => ({
      display_name: `Contributor ${index + 1}`, slug: `contributor-${index}`,
      title: "Caseworker", photo_url: "", has_public_page: false,
    }));
    render(<MemoryRouter><CaseDetailBanner
      caseData={makeCase({ authors, case_publish_date: "2026-01-03" })}
      resolvedEntities={{}} actions={<button>Submit information</button>}
    /></MemoryRouter>);
    const main = screen.getByTestId("case-dossier-main");
    const sidebar = screen.getByTestId("case-dossier-sidebar");
    const action = screen.getByRole("button", { name: "Submit information" });
    expect(main.contains(action)).toBe(false);
    expect(action.compareDocumentPosition(main)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(sidebar.querySelectorAll('[data-testid="author-card"]')).toHaveLength(3);
    expect(main.querySelector('[data-testid="case-byline"]')).toBeNull();
    expect(screen.getByTestId("case-byline-published").compareDocumentPosition(screen.getByTestId("case-byline-authors"))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("omits the hero image when the case has no photo", () => {
    renderBanner(makeCase());

    expect(screen.queryByTestId("case-detail-hero")).toBeNull();
    expect(screen.queryByTestId("case-detail-hero-image")).toBeNull();
    expect(screen.getByTestId("case-detail-metadata").className).toContain("layout-container");
  });

  it("keeps the hero and the record in the same page-width container when a photo exists", () => {
    renderBanner(makeCase({ banner: TEST_BANNER }));

    expect(screen.getByTestId("case-detail-hero").closest(".layout-container")).not.toBeNull();
    expect(screen.getByTestId("case-detail-metadata").className).toContain("layout-container");
  });

  it("keeps the banner as its own full-width section, above the title", () => {
    const { container } = renderBanner(makeCase({ banner: TEST_BANNER }));
    const heroImage = screen.getByTestId("case-detail-hero-image");
    const title = screen.getByRole("heading", { name: "Test case title" });

    expect(heroImage.className).not.toContain("absolute");
    expect(heroImage.getAttribute("width")).toBe("1400");
    expect(container.querySelector("[class*='bg-gradient']")).toBeNull();
    expect(screen.getByTestId("case-detail-hero").compareDocumentPosition(title)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    // Contained, never cropped: uploads are portraits and scans as well as cards.
    expect(heroImage.className).toContain("object-contain");
  });

  it("renders the short description as a lead at the top of the case", () => {
    renderBanner(makeCase());
    expect(screen.getByText(SHORT_DESC)).toBeTruthy();
    // Still alongside the title.
    expect(screen.getByText("Test case title")).toBeTruthy();
  });

  it("omits the deck when short_description is only whitespace", () => {
    const { container } = renderBanner(makeCase({ short_description: "   " }));
    expect(container.textContent).not.toContain(SHORT_DESC);
    expect(screen.getByText("Test case title")).toBeTruthy();
  });

  it("omits the deck when short_description is null", () => {
    renderBanner(makeCase({ short_description: null }));
    expect(screen.getByText("Test case title")).toBeTruthy();
  });
});

describe("CaseDetailBanner public_notes byline (on-screen)", () => {
  it("renders the public_notes byline on screen (not just in the print block)", () => {
    renderBanner(makeCase({ public_notes: "Case drafted by the casework team." }));
    const byline = screen.getByTestId("case-byline");
    expect(byline).toBeTruthy();
    expect(byline.textContent).toContain("Case drafted by the casework team.");
  });

  it("renders nothing when public_notes is empty", () => {
    renderBanner(makeCase({ public_notes: "" }));
    expect(screen.queryByTestId("case-byline")).toBeNull();
  });
});

describe("CaseDetailBanner breadcrumb defaults", () => {
  it("takes its default labels from i18n, not hardcoded English", () => {
    // CaseDetail — the only production caller — passes neither homeLabel nor
    // casesLabel, so these defaults ARE what renders. They used to be the
    // literals "jawafdehi.org" and "case", which a Nepali reader saw untranslated.
    renderBanner(makeCase());

    const nav = screen.getByRole("navigation", { name: /breadcrumb/i });

    // The mock returns the key when no fallback is given, so a translated
    // default shows up as its key and a hardcoded string as itself.
    expect(nav.textContent).toContain("nav.home");
    expect(nav.textContent).toContain("nav.cases");
    expect(nav.textContent).not.toContain("jawafdehi.org");
  });

  it("still prefers labels the caller supplies", () => {
    render(
      <MemoryRouter>
        <CaseDetailBanner
          caseData={makeCase()}
          resolvedEntities={{}}
          homeLabel="Jawafdehi"
          casesLabel="Cases"
        />
      </MemoryRouter>,
    );

    const nav = screen.getByRole("navigation", { name: /breadcrumb/i });
    expect(nav.textContent).toContain("Jawafdehi");
    expect(nav.textContent).toContain("Cases");
    expect(nav.textContent).not.toContain("nav.cases");
  });
});

describe("CaseDetailBanner case stages", () => {
  const STAGES: CaseDetail["dates"] = {
    stages: [
      { stage: "investigation", start: "2021-03-01", end: "2021-09-14" },
      {
        stage: "initial",
        start: "2021-10-02",
        end: "2023-06-09",
        courtcase_iri: "https://jawafdehi.org/courtcase/special/080-cr-0044",
      },
      { stage: "appeal", start: "2023-07-11", notes: "बेन्च गठन भएको छैन" },
    ],
  };

  it("renders one labelled row per stage instead of one 'Case date' range", () => {
    // "मुद्दा मिति / Case date" read to the public as when the corruption
    // happened. These are court registration and verdict dates, and there are
    // as many of them as there are forums.
    renderBanner(makeCase({ dates: STAGES }));

    const rows = screen.getAllByTestId("case-stage-row");
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.getAttribute("data-stage"))).toEqual([
      "investigation",
      "initial",
      "appeal",
    ]);
  });

  it("drops the single 'Case date' label the stage rows replace", () => {
    const { container } = renderBanner(makeCase({ dates: STAGES }));

    expect(container.textContent).not.toContain("caseDetail.period");
  });

  it("shows a pending stage's note, so the reader learns why it has no end", () => {
    renderBanner(makeCase({ dates: STAGES }));

    expect(screen.getByTestId("case-stage-note").textContent).toContain(
      "बेन्च गठन भएको छैन",
    );
  });

  it("renders no date block at all for a case with no stages", () => {
    renderBanner(makeCase({ dates: { stages: [] } }));

    expect(screen.queryByTestId("case-stage-dates")).toBeNull();
    expect(screen.queryAllByTestId("case-stage-row")).toHaveLength(0);
  });

  it("keeps the timeline OUT of the fact grid, so it gets the full column", () => {
    // `.case-dossier-facts > div` is a 190px label column beside the value.
    // The rail rendered inside it was squeezed into that 190px track with the
    // value column left empty. Out here it spans the main column instead —
    // the same width the Related Court Cases panel below it gets.
    renderBanner(makeCase({ dates: STAGES }));

    const timeline = screen.getByTestId("case-stage-dates");
    expect(timeline.closest(".case-dossier-facts")).toBeNull();
    expect(timeline.closest('[data-testid="case-dossier-main"]')).not.toBeNull();
  });

  it("orders the stages left to right as one list, not a set of loose rows", () => {
    // The order IS the information — investigation, then first instance, then
    // appeal — so it is marked up as an ordered list, and a screen reader
    // announces "3 items" rather than three unrelated paragraphs.
    renderBanner(makeCase({ dates: STAGES }));

    const list = screen.getByRole("list");
    expect(list.tagName).toBe("OL");
    expect(list.querySelectorAll('[data-testid="case-stage-row"]')).toHaveLength(3);
  });

  it("lets a keyboard reach the scrolling rail", () => {
    // A horizontally scrolling region that only answers to a mouse strands
    // keyboard users at whatever stage happens to fit on screen.
    renderBanner(makeCase({ dates: STAGES }));

    expect(screen.getByTestId("case-stage-dates").getAttribute("tabindex")).toBe("0");
  });
});

describe("CaseDetailBanner chips", () => {
  // The lifecycle chip was dropped from every Jawafdehi case surface: a reader
  // could not tell "ongoing" from "under investigation", and both labels
  // overstated what the record says. Court-case cards keep their own status.
  it("renders no lifecycle chip, whatever the API says the status is", () => {
    renderBanner(makeCase({ state: "PUBLISHED", status: "concluded" }));

    expect(screen.queryByText("caseDetail.status.concluded")).toBeNull();
    expect(screen.queryByText("caseDetail.status.underInvestigation")).toBeNull();
  });

  it("reads the renamed offence_type in preference to the deprecated case_type", () => {
    renderBanner(
      makeCase({ case_type: "CORRUPTION", offence_type: "MONEY_LAUNDERING" }),
    );

    expect(screen.getByText("cases.type.moneyLaundering")).toBeTruthy();
  });
});

describe("CaseDetailBanner English title", () => {
  it("shows a caseworker-written English title under the heading, marked as English", () => {
    renderBanner(makeCase({ title: "नमुना सहकारी प्रकरण", title_en: "Namuna Cooperative Fraud" }));
    const english = screen.getByText("Namuna Cooperative Fraud");
    // Real, visible text an English query can match — and labelled as English.
    expect(english.getAttribute("lang")).toBe("en");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("नमुना सहकारी प्रकरण");
  });

  it.each([
    ["absent", undefined],
    ["blank", "   "],
    ["the same as the heading", "नमुना सहकारी प्रकरण"],
  ])("shows nothing when it is %s", (_, titleEn) => {
    const { container } = renderBanner(makeCase({ title: "नमुना सहकारी प्रकरण", title_en: titleEn }));
    expect(container.querySelector('p[lang="en"]')).toBeNull();
  });
});

describe("CaseDetailBanner photo credit", () => {
  const credit = { text: "Photo: Nepal Press", url: "https://example.com/story", license: "" };

  it("links the credit to its source, and drops it when a fallback image takes over", () => {
    renderBanner(makeCase({ banner: { ...TEST_BANNER, credit }, banner_url: "https://example.com/old.jpg" }));
    expect(screen.getByRole("link", { name: credit.text }).getAttribute("href")).toBe(credit.url);
    fireEvent.error(screen.getByTestId("case-detail-hero-image"));
    expect(screen.queryByTestId("image-credit")).toBeNull();
  });

  it("shows a licence stored as an address by its site name", () => {
    const license = "https://www.example.com/a/very/long/story";
    renderBanner(makeCase({ banner: { ...TEST_BANNER, credit: { ...credit, license } } }));
    expect(screen.getByRole("link", { name: "example.com" }).getAttribute("href")).toBe(license);
  });

  it("shows no line without a credit, and never links an unsafe address", () => {
    const { unmount } = renderBanner(makeCase({ banner: TEST_BANNER }));
    expect(screen.queryByTestId("image-credit")).toBeNull();
    unmount();
    renderBanner(makeCase({ banner: { ...TEST_BANNER, credit: { ...credit, url: "javascript:alert(1)" } } }));
    expect(screen.getByTestId("image-credit").querySelector("a")).toBeNull();
  });
});
