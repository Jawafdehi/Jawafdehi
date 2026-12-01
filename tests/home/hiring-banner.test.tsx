// SPDX-License-Identifier: Hippocratic-3.0
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

import en from "@/i18n/locales/en.json";
import ne from "@/i18n/locales/ne.json";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], en) ?? key,
    i18n: { language: "en", resolvedLanguage: "en" },
  }),
}));

import { HiringBanner } from "@/components/home/hiring-banner";
import {
  HIRING_BANNER,
  HIRING_BANNER_DISMISSED_ATTR,
  HIRING_BANNER_DISMISSED_KEY,
  hiringBannerActive,
  subscribeHiringBannerEnd,
} from "@/lib/hiring-banner";

const at = (path: string) => (
  <MemoryRouter initialEntries={[path]}>
    <HiringBanner />
  </MemoryRouter>
);

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.documentElement.removeAttribute(HIRING_BANNER_DISMISSED_ATTR);
});

describe("HiringBanner", () => {
  it("shows on the homepage with a link to the opening and a labelled close button", () => {
    render(at("/"));
    const link = screen.getByRole("link", { name: "Learn more" });
    expect(link.getAttribute("href")).toBe("/updates/2026-11-18-legal-researcher-opening");
    expect(screen.getByRole("button", { name: en.hiringBanner.dismiss })).toBeTruthy();
    expect(screen.getByRole("complementary", { name: en.hiringBanner.label })).toBeTruthy();
    expect(screen.getByText(/We're hiring a Legal Researcher\./).closest("p")?.getAttribute("lang")).toBe("en");
  });

  it("is in the server-rendered homepage, so it takes its space before hydration", () => {
    expect(renderToString(at("/"))).toContain('data-announcement="hiring"');
  });

  it.each(["/search", "/about", "/updates/2026-11-18-legal-researcher-opening"])("stays off %s", (path) => {
    const { container } = render(at(path));
    expect(container.innerHTML).toBe("");
  });

  it("closes, and stays closed on the next visit", () => {
    const first = render(at("/"));
    fireEvent.click(screen.getByRole("button", { name: en.hiringBanner.dismiss }));
    expect(first.container.innerHTML).toBe("");
    expect(window.localStorage.getItem(HIRING_BANNER_DISMISSED_KEY)).toBe("true");
    expect(document.documentElement.hasAttribute(HIRING_BANNER_DISMISSED_ATTR)).toBe(true);
    first.unmount();

    const second = render(at("/"));
    expect(second.container.innerHTML).toBe("");
  });
});

describe("hiringBannerActive", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  it("is on with no end date, off when switched off, off after its end", () => {
    expect(hiringBannerActive(now, { enabled: true, endsAt: null })).toBe(true);
    expect(hiringBannerActive(now, { enabled: false, endsAt: null })).toBe(false);
    expect(hiringBannerActive(now, { enabled: true, endsAt: "2026-12-02T00:00:00Z" })).toBe(true);
    expect(hiringBannerActive(now, { enabled: true, endsAt: "2026-11-30T00:00:00Z" })).toBe(false);
  });
  it("notifies once the end date passes, so an open page drops the strip", () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const onChange = vi.fn();
    const config = { enabled: true, endsAt: "2026-12-01T01:00:00Z" };
    const unsubscribe = subscribeHiringBannerEnd(onChange, config);
    vi.advanceTimersByTime(59 * 60 * 1000);
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2 * 60 * 1000);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(hiringBannerActive(Date.now(), config)).toBe(false);
    unsubscribe();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
  it("ships switched on", () => {
    expect(HIRING_BANNER.enabled).toBe(true);
  });
});

describe("pre-paint hide", () => {
  it("index.html reads the same storage key and sets the attribute the CSS hides on", () => {
    const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
    const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
    expect(html).toContain(`'${HIRING_BANNER_DISMISSED_KEY}'`);
    expect(html).toContain(`'${HIRING_BANNER_DISMISSED_ATTR}'`);
    expect(css).toContain(`html[${HIRING_BANNER_DISMISSED_ATTR}] .hiring-banner`);
  });
});

describe("copy", () => {
  it("is the same English sentence and link in both site languages", () => {
    expect(Object.keys(ne.hiringBanner).sort()).toEqual(Object.keys(en.hiringBanner).sort());
    expect(en.hiringBanner.sentence).toBe("We're hiring a Legal Researcher.");
    expect(en.hiringBanner.cta).toBe("Learn more");
    expect(ne.hiringBanner.sentence).toBe(en.hiringBanner.sentence);
    expect(ne.hiringBanner.cta).toBe(en.hiringBanner.cta);
  });
});
