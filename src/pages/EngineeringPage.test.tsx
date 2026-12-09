import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback ?? key,
    i18n: { resolvedLanguage: "en", language: "en" },
  }),
}));

import EngineeringPage from "@/pages/EngineeringPage";

describe("EngineeringPage", () => {
  it("renders the overview article from markdown, with its tables and section nav", () => {
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={["/engineering/"]}>
          <EngineeringPage slug="overview" />
        </MemoryRouter>
      </HelmetProvider>,
    );

    expect(screen.getByRole("heading", { level: 1, name: /Engineering @ Jawafdehi/ })).toBeTruthy();
    for (const h of ["What we build", "How we work", "The hard problems", "Get involved"]) {
      expect(screen.getByRole("heading", { level: 2, name: h })).toBeTruthy();
    }
    expect(screen.getAllByRole("table")).toHaveLength(2);
    const nav = screen.getByRole("navigation", { name: "Engineering" });
    expect(nav.querySelector('a[href="/engineering/"]')?.getAttribute("aria-current")).toBe("page");
    // Off-site links leave in a new tab.
    expect(screen.getByRole("link", { name: "Jawafdehi Chat" }).getAttribute("target")).toBe("_blank");
  });
});
