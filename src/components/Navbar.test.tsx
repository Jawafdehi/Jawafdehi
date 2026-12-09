import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// Passthrough i18n so assertions key off the translation key, not the copy.
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback ?? key,
    i18n: { resolvedLanguage: "ne", language: "ne", changeLanguage: vi.fn() },
  }),
}));

// The command palette pulls in the whole search index; irrelevant here.
vi.mock("@/components/AppSearchCommand", () => ({
  AppSearchCommand: () => null,
}));

import { Navbar } from "@/components/Navbar";

const renderNavbar = (path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Navbar />
    </MemoryRouter>,
  );

beforeAll(() => {
  // Radix's popper and focus-scope machinery needs browser APIs jsdom lacks.
  // Without these the dropdown and sheet never mount their content.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;

  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;

  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
});

describe("Navbar — the Open House entry", () => {
  // It lives in the "हाम्रो बारेमा" (about) group, which BOTH the desktop
  // dropdown and the mobile sheet map from one array. These two tests exist
  // because neither renderer appears in the pre-rendered HTML — Radix mounts
  // both only once opened — so a build-output grep cannot verify either one.
  it("appears in the desktop about dropdown", async () => {
    renderNavbar();

    // Opened by keyboard: Enter exercises the keyboard path of the mega menu.
    fireEvent.keyDown(screen.getByRole("button", { name: /nav\.about/ }), { key: "Enter" });

    await waitFor(() => {
      const link = screen
        .getAllByRole("link")
        .find((el) => el.getAttribute("href") === "/openhouse/");
      expect(link).toBeTruthy();
      expect(link?.textContent).toContain("nav.openHouse");
    });
  });

  it("appears in the mobile navigation sheet, inside the collapsed About group", async () => {
    renderNavbar();

    fireEvent.click(screen.getByRole("button", { name: /nav\.menu/ }));
    const sheet = await screen.findByRole("dialog");
    const hasLink = () => within(sheet).queryAllByRole("link").some((el) => el.getAttribute("href") === "/openhouse/");
    const about = within(sheet).getByRole("button", { name: /nav\.about/ });

    // Collapsed by default, like the bar.
    expect(about.getAttribute("aria-expanded")).toBe("false");
    expect(hasLink()).toBe(false);
    fireEvent.click(about);
    expect(about.getAttribute("aria-expanded")).toBe("true");
    expect(hasLink()).toBe(true);
    fireEvent.click(about);
    expect(hasLink()).toBe(false);
  });
});

describe("Navbar — the Jawafdehi MCP entry", () => {
  // Same shape as the Open House pair above, and for the same reason: the
  // archive group feeds both renderers from one array, and Radix mounts
  // neither until opened, so no build-output grep can see this entry.
  it("appears in the desktop archive dropdown", async () => {
    renderNavbar();

    fireEvent.keyDown(screen.getByRole("button", { name: /Archive/ }), { key: "Enter" });

    // The header's "Connect your AI" button also links to /ai, so look for the
    // dropdown's own entry by its text rather than taking the first /ai link.
    await waitFor(() => {
      const link = screen
        .getAllByRole("link")
        .find((el) => el.getAttribute("href") === "/ai/" && el.textContent?.includes("Jawafdehi MCP"));
      expect(link).toBeTruthy();
    });
  });

  it("appears in the mobile navigation sheet, inside the Archive group", async () => {
    renderNavbar();

    fireEvent.click(screen.getByRole("button", { name: /nav\.menu/ }));
    const sheet = await screen.findByRole("dialog");
    const mcpLink = () =>
      within(sheet).queryAllByRole("link").find((el) => el.getAttribute("href") === "/ai/" && el.textContent?.includes("Jawafdehi MCP"));
    expect(mcpLink()).toBeUndefined();
    fireEvent.click(within(sheet).getByRole("button", { name: /Archive/ }));
    expect(mcpLink()).toBeTruthy();
  });

  it("keeps top-level links, Donate and AI visible in the mobile sheet, highlighted like the bar", async () => {
    renderNavbar();

    fireEvent.click(screen.getByRole("button", { name: /nav\.menu/ }));
    const sheet = await screen.findByRole("dialog");
    const href = (h: string) => within(sheet).getAllByRole("link").filter((el) => el.getAttribute("href") === h);
    for (const h of ["/", "/volunteer/", "/updates/"]) expect(href(h)).toHaveLength(1);
    expect(href("/blog/")).toHaveLength(0);
    expect(href("/donate/")[0].className).toContain("bg-accent");
    expect(href("/ai/")[0].className).toContain("bg-primary");
  });

  // The menu entry and the active-state path check were two lists of the same
  // paths, and they drifted the moment /mcp was added to only one: the entry
  // appeared, and the Archive trigger went dark on the page it led to. The
  // check is derived from the menu now, and this covers it. /search is the
  // control — without it, a test that stopped exercising the active state at
  // all would still pass.
  //
  // The active item is a pill inside the nav track: white on light pages,
  // full-white text with no fill on the dark heroes (/ai), where the at-rest
  // header is light-on-dark.
  it.each([
    // Both forms: the links are slash-terminated (the canonical URL), and the
    // slashed path is what a visitor's address bar actually holds.
    ["/ai", "text-primary-foreground"],
    ["/ai/", "text-primary-foreground"],
    ["/search", "bg-surface"],
    ["/search/", "bg-surface"],
  ])("keeps the Archive trigger active on %s", (path, activeClass) => {
    renderNavbar(path);

    const classes = screen.getByRole("button", { name: /Archive/ }).className.split(/\s+/);
    expect(classes).toContain(activeClass);
  });
});

describe("Navbar — the Research group", () => {
  // Research is a top-level group of its own; each study is an external site.
  const RESEARCH_LINKS = [
    ["https://nrn.jawafdehi.org", "Non Resident Nepalese"],
    ["https://research.jawafdehi.org", "CIAA"],
  ] as const;

  it("lists NRN and CIAA in the desktop Research dropdown, opened in a new tab", async () => {
    renderNavbar();

    fireEvent.keyDown(screen.getByRole("button", { name: /Research/ }), { key: "Enter" });

    await waitFor(() => {
      for (const [href, label] of RESEARCH_LINKS) {
        const link = screen.getAllByRole("link").find((el) => el.getAttribute("href") === href);
        expect(link?.textContent).toContain(label);
        expect(link?.getAttribute("target")).toBe("_blank");
      }
    });
  });

  it("is no longer inside the Archive dropdown", async () => {
    renderNavbar();

    fireEvent.keyDown(screen.getByRole("button", { name: /Archive/ }), { key: "Enter" });
    await screen.findByRole("list", { name: /Archive/ });
    expect(screen.queryAllByRole("link").some((el) => el.getAttribute("href")?.includes("research.jawafdehi.org"))).toBe(false);
  });

  it("appears in the mobile navigation sheet as a collapsed group", async () => {
    renderNavbar();

    fireEvent.click(screen.getByRole("button", { name: /nav\.menu/ }));
    const sheet = await screen.findByRole("dialog");
    const hrefs = () => within(sheet).queryAllByRole("link").map((el) => el.getAttribute("href"));
    expect(hrefs()).not.toContain("https://nrn.jawafdehi.org");
    fireEvent.click(within(sheet).getByRole("button", { name: /Research/ }));
    for (const [href] of RESEARCH_LINKS) expect(hrefs()).toContain(href);
  });
});
