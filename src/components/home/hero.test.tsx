import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("react-i18next", () => {
  const translation = { t: (key: string) => key, i18n: { language: "en" } };
  return { useTranslation: () => translation };
});
vi.mock("@/components/home/hero-search-typeahead", () => ({ HeroSearchTypeahead: () => null }));

import { Hero } from "./hero";

describe("Hero: the page of record", () => {
  it("gives phones a short strip over the eyebrow and desktops the full column, both decorative", () => {
    const { container } = render(<Hero />);
    const records = [...container.querySelectorAll('[aria-hidden="true"]')].filter((el) =>
      el.querySelector(".record-write"),
    );
    expect(records).toHaveLength(2);
    const [phone, desktop] = records;

    // Phone strip: hidden from lg up, above the eyebrow, six rows, with the scan.
    expect(phone.className).toContain("lg:hidden");
    expect(phone.nextElementSibling?.textContent).toBe("home.hero.eyebrow");
    expect(phone.querySelectorAll(":scope > div")).toHaveLength(6);
    expect(phone.querySelector(".record-scan")).toBeTruthy();

    // Desktop column: only from lg up, the full eighteen rows, with the scan.
    expect(desktop.className).toContain("hidden");
    expect(desktop.className).toContain("lg:flex");
    expect(desktop.querySelectorAll(":scope > div")).toHaveLength(18);
    expect(desktop.querySelector(".record-scan")).toBeTruthy();
  });

  it("staggers the strip's rows so they write in one after another", () => {
    const { container } = render(<Hero />);
    const phone = container.querySelector(".lg\\:hidden") as HTMLElement;
    const delays = [...phone.querySelectorAll<HTMLElement>(":scope > div > .record-write:first-child")].map((el) =>
      Number.parseInt(el.style.getPropertyValue("--record-delay"), 10),
    );
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(new Set(delays).size).toBe(delays.length);
  });
});
