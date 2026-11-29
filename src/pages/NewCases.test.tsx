import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import en from "@/i18n/locales/en.json";
import type { Case, PaginatedCaseList } from "@/types/jds";

// Resolve keys against the real English copy (with i18next's _one/_other
// plurals and {{}} interpolation), so assertions read what a visitor reads.
const lookup = (key: string): unknown =>
  key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], en);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => {
      let value = lookup(key);
      if (value === undefined && typeof options?.count === "number") {
        value = lookup(`${key}_${options.count === 1 ? "one" : "other"}`);
      }
      if (typeof value !== "string") return key;
      return value.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(options?.[name] ?? ""));
    },
    i18n: { language: "en", resolvedLanguage: "en" },
  }),
}));

const getCases = vi.fn();
vi.mock("@/services/jds-api", () => ({
  getCases: (...args: unknown[]) => getCases(...args),
}));

import NewCases from "@/pages/NewCases";

const wrap = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <NewCases />
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
};

const makeCase = (id: number, date: string, extra: Partial<Case> = {}) =>
  ({
    id,
    slug: `case-${id}`,
    title: `नेपाली शीर्षक ${id}`,
    title_en: `English title ${id}`,
    short_description: `Summary ${id}`,
    offence_type: "CORRUPTION",
    case_type: "CORRUPTION",
    tags: [],
    court_cases: [],
    case_publish_date: date,
    ...extra,
  }) as unknown as Case;

// A fake /api/cases/ over `cases`, honouring the params the page sends: the
// inclusive publish-date bounds, page_size and page, with DRF's count/next.
const api = (cases: Case[]) =>
  getCases.mockImplementation(
    (params: { published_after?: string; published_before?: string; page_size?: number; page?: number } = {}) => {
      const hits = cases
        .filter((c) => {
          const day = (c.case_publish_date ?? "").slice(0, 10);
          if (!day) return false;
          if (params.published_after && day < params.published_after) return false;
          if (params.published_before && day > params.published_before) return false;
          return true;
        })
        .sort((x, y) => ((x.case_publish_date ?? "") < (y.case_publish_date ?? "") ? 1 : -1));
      const size = params.page_size ?? 100;
      const pageNo = params.page ?? 1;
      const results = hits.slice((pageNo - 1) * size, pageNo * size);
      const more = pageNo * size < hits.length;
      const response: PaginatedCaseList = {
        count: hits.length,
        next: more ? `https://api.jawafdehi.org/api/cases/?page=${pageNo + 1}` : null,
        previous: null,
        results,
      };
      return Promise.resolve(response);
    },
  );

beforeEach(() => {
  getCases.mockReset();
  // Thursday 26 Nov 2026, midday in Kathmandu. Only Date is faked, so
  // react-query's timers still run.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-26T06:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("/new-cases", () => {
  it("asks each week for its own count and first rows, and lists the cases by week", async () => {
    api([
      makeCase(1, "2026-11-24", {
        tags: ["land-grab"],
        court_cases: ["https://jawafdehi.org/courtcase/special/083-cr-0063"],
      }),
      makeCase(2, "2026-11-12"),
      makeCase(3, "2026-08-01"), // outside the window
    ]);
    wrap();

    const link = await screen.findByRole("link", { name: "English title 1" });
    expect(link.getAttribute("href")).toBe("/case/case-1/");
    expect(getCases).toHaveBeenCalledWith(
      expect.objectContaining({
        ordering: "-case_publish_date",
        published_after: "2026-11-20",
        published_before: "2026-11-26",
        page_size: 10,
      }),
    );
    // Nine weeks (eight and a spare) plus the "anything older?" probe, all at
    // once: no request waits for another.
    expect(getCases).toHaveBeenCalledTimes(10);

    const thisWeek = screen.getByRole("region", { name: "20–26 Nov 2026" });
    expect(within(thisWeek).getByText("This week")).toBeTruthy();
    expect(within(thisWeek).getByText("1 case")).toBeTruthy();
    expect(within(thisWeek).getByText("Land Grab")).toBeTruthy();
    expect(
      within(thisWeek)
        .getByRole("link", { name: /083-CR-0063 · Special Court/ })
        .getAttribute("href"),
    ).toBe("/courtcase/special/083-cr-0063");

    const lastWeek = await screen.findByRole("region", { name: "13–19 Nov 2026" });
    expect(within(lastWeek).getByText(/No new cases/)).toBeTruthy();
    expect(await screen.findByRole("link", { name: "English title 2" })).toBeTruthy();
    expect(screen.queryByText("English title 3")).toBeNull();
    // Eight weeks, the quiet past ones included.
    await waitFor(() => expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(8));
  });

  it("draws a week as soon as it loads, without waiting for slower weeks", async () => {
    const cases = [makeCase(1, "2026-11-24"), makeCase(2, "2026-10-05")];
    api(cases);
    const fast = getCases.getMockImplementation()!;
    // The oldest week never answers.
    getCases.mockImplementation((params: { published_after?: string }) =>
      params.published_after === "2026-10-02" ? new Promise(() => {}) : fast(params),
    );
    wrap();

    expect(await screen.findByRole("link", { name: "English title 1" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "English title 2" })).toBeNull();
  });

  it("draws past weeks while the current week is still loading or failed", async () => {
    api([makeCase(2, "2026-11-12")]);
    const fast = getCases.getMockImplementation()!;
    getCases.mockImplementation((params: { published_after?: string }) =>
      params.published_after === "2026-11-20" ? Promise.reject(new Error("502")) : fast(params),
    );
    wrap();

    expect(await screen.findByRole("link", { name: "English title 2" })).toBeTruthy();
    // The failed current week keeps its place and says so; the page is not an error.
    const thisWeek = screen.getByRole("region", { name: "20–26 Nov 2026" });
    expect(within(thisWeek).getByText(/couldn't load the cases/)).toBeTruthy();
    expect(screen.queryByText("New cases didn't load")).toBeNull();
  });

  it("offers older weeks when the unshown spare week failed to load", async () => {
    api([makeCase(1, "2026-11-24")]);
    const fast = getCases.getMockImplementation()!;
    getCases.mockImplementation((params: { published_after?: string }) =>
      params.published_after === "2026-09-25" ? Promise.reject(new Error("502")) : fast(params),
    );
    wrap();
    expect(await screen.findByRole("button", { name: "Show older weeks" })).toBeTruthy();
  });

  it("hides an empty current week and opens on last week", async () => {
    api([makeCase(2, "2026-11-12"), makeCase(4, "2026-09-30")]);
    wrap();

    await screen.findByRole("link", { name: "English title 2" });
    expect(screen.queryByRole("region", { name: "20–26 Nov 2026" })).toBeNull();
    expect(screen.queryByText("This week")).toBeNull();
    await waitFor(() => expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(8));
    const headings = screen.getAllByRole("heading", { level: 2 });
    // Still eight weeks: the spare older week fills the window.
    expect(headings[0].textContent).toBe("13–19 Nov 2026");
    expect(headings[7].textContent).toBe("25 Sep – 1 Oct 2026");
    // Last week is a past week, so it still says it was quiet.
    const lastWeek = screen.getByRole("region", { name: "13–19 Nov 2026" });
    expect(within(lastWeek).getByText("Last week")).toBeTruthy();
    expect(within(lastWeek).getByText(/No new cases/)).toBeTruthy();
    expect(await screen.findByRole("link", { name: "English title 4" })).toBeTruthy();
  });

  it("drops a tag that only repeats the offence", async () => {
    api([makeCase(1, "2026-11-24", { offence_type: "MONEY_LAUNDERING", tags: ["money-laundering", "land-grab"] })]);
    wrap();
    const row = (await screen.findByRole("link", { name: "English title 1" })).closest("li") as HTMLElement;
    expect(within(row).getAllByText("Money Laundering")).toHaveLength(1);
    expect(within(row).getByText("Land Grab")).toBeTruthy();
  });

  it("shows a long week's first ten with its full count, and loads the rest on request", async () => {
    api(Array.from({ length: 112 }, (_, i) => makeCase(i + 1, "2026-11-24")));
    wrap();

    const thisWeek = await screen.findByRole("region", { name: "20–26 Nov 2026" });
    expect(within(thisWeek).getByText("112 cases")).toBeTruthy();
    expect(within(thisWeek).getAllByRole("listitem")).toHaveLength(10);

    fireEvent.click(within(thisWeek).getByRole("button", { name: "Show all 112 cases" }));
    await waitFor(() => expect(within(thisWeek).getAllByRole("listitem")).toHaveLength(100));
    expect(getCases).toHaveBeenCalledWith(
      expect.objectContaining({ published_after: "2026-11-20", page_size: 100, page: 1 }),
    );

    fireEvent.click(within(thisWeek).getByRole("button", { name: "Show more (12 left)" }));
    await waitFor(() => expect(within(thisWeek).getAllByRole("listitem")).toHaveLength(112));
    expect(within(thisWeek).queryByRole("button", { name: /Show more/ })).toBeNull();
  });

  it("loads older weeks", async () => {
    api([makeCase(1, "2026-11-24"), makeCase(2, "2026-01-01")]);
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: "Show older weeks" }));
    await waitFor(() =>
      expect(getCases).toHaveBeenCalledWith(
        expect.objectContaining({ published_after: "2026-07-31", published_before: "2026-08-06" }),
      ),
    );
    await waitFor(() => expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(16));
  });

  it("hides 'show older' when there is nothing older", async () => {
    api([makeCase(1, "2026-11-24")]);
    wrap();
    await screen.findByRole("link", { name: "English title 1" });
    await waitFor(() => expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(8));
    expect(screen.queryByRole("button", { name: "Show older weeks" })).toBeNull();
    // It asked for one case from before the oldest fetched week.
    expect(getCases).toHaveBeenCalledWith(
      expect.objectContaining({ ordering: "-case_publish_date", published_before: "2026-09-24", page_size: 1 }),
    );
  });

  it("offers older weeks when the only older case sits in the unshown spare week", async () => {
    api([makeCase(1, "2026-11-24"), makeCase(9, "2026-09-26")]);
    wrap();
    expect(await screen.findByRole("button", { name: "Show older weeks" })).toBeTruthy();
  });

  it("links the feeds and the newsletter, and advertises the feeds in the head", async () => {
    api([]);
    wrap();

    expect(screen.getByRole("link", { name: "RSS feed" }).getAttribute("href")).toBe(
      "https://api.jawafdehi.org/api/feeds/new-cases.rss?lang=en",
    );
    expect(screen.getByRole("link", { name: "Atom feed" }).getAttribute("href")).toBe(
      "https://api.jawafdehi.org/api/feeds/new-cases.atom?lang=en",
    );
    expect(screen.getByRole("link", { name: "Email newsletter" }).getAttribute("href")).toBe(
      "#footer-newsletter-title",
    );
    await waitFor(() => {
      expect(
        document.head.querySelector('link[rel="alternate"][type="application/rss+xml"]')?.getAttribute("href"),
      ).toBe("https://api.jawafdehi.org/api/feeds/new-cases.rss?lang=en");
      expect(document.head.querySelector('link[rel="alternate"][type="application/atom+xml"]')).not.toBeNull();
    });
  });

  it("says so when the cases don't load", async () => {
    getCases.mockRejectedValue(new Error("boom"));
    wrap();
    expect(await screen.findByText("New cases didn't load")).toBeTruthy();
  });
});
