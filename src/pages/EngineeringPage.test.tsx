import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback ?? key,
    i18n: { resolvedLanguage: "en", language: "en" },
  }),
}));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));

import EngineeringPage from "@/pages/EngineeringPage";

const page = () => (
  <MemoryRouter initialEntries={["/engineering/"]}>
    <EngineeringPage slug="overview" />
  </MemoryRouter>
);

afterEach(() => {
  document.body.innerHTML = "";
});

// On the client the article is a lazy chunk (src/content/engineering/bodies.tsx),
// as in the browser: nothing registers the eager bodies here.
describe("EngineeringPage on the client", () => {
  // First: once a lazy() chunk has resolved it renders synchronously.
  it("keeps showing the pre-rendered article while the chunk loads, so the page never flashes empty", () => {
    const server = document.createElement("div");
    server.innerHTML = '<article data-engineering-body="overview" lang="en"><h2>PRE-RENDERED</h2></article>';
    document.body.appendChild(server);

    const { container } = render(page());
    expect(container.querySelector('[data-engineering-body="overview"]')?.textContent).toContain("PRE-RENDERED");
  });

  it("renders the article from markdown once its chunk arrives, with tables and section nav", async () => {
    render(page());

    expect(screen.getByRole("heading", { level: 1, name: /Engineering @ Jawafdehi/ })).toBeTruthy();
    for (const h of ["What we build", "How we work", "The hard problems", "Get involved"]) {
      expect(await screen.findByRole("heading", { level: 2, name: h })).toBeTruthy();
    }
    expect(screen.getAllByRole("table")).toHaveLength(2);
    const nav = screen.getByRole("navigation", { name: "Engineering" });
    expect(nav.querySelector('a[href="/engineering/"]')?.getAttribute("aria-current")).toBe("page");
    // Off-site links leave in a new tab.
    expect(screen.getByRole("link", { name: "Jawafdehi Chat" }).getAttribute("target")).toBe("_blank");
  });
});

describe("EngineeringPage in the pre-render", () => {
  it("renders the whole article synchronously once the eager bodies are registered", async () => {
    const { registerEagerEngineeringBodies } = await import("@/content/engineering/bodies");
    const { EAGER_ENGINEERING_BODIES } = await import("@/content/engineering/eager-bodies");
    registerEagerEngineeringBodies(EAGER_ENGINEERING_BODIES);
    try {
      const html = renderToString(page());
      expect(html).toContain("What we build");
      expect(html).toContain("Infrastructure on a nonprofit budget");

      const aiSafety = renderToString(
        <MemoryRouter initialEntries={["/engineering/ai-safety/"]}>
          <EngineeringPage slug="ai-safety" />
        </MemoryRouter>,
      );
      for (const h of ["The risk we care about most", "What is in place today", "What we are building next"]) {
        expect(aiSafety).toContain(h);
      }
    } finally {
      registerEagerEngineeringBodies({});
    }
  });
});
