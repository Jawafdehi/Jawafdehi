import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

import Volunteer from "@/pages/Volunteer";
import en from "@/i18n/locales/en.json";
import ne from "@/i18n/locales/ne.json";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en) as string,
    i18n: { language: "en" },
  }),
}));

describe("Volunteer landing page", () => {
  const renderPage = () =>
    render(
      <HelmetProvider>
        <MemoryRouter>
          <Volunteer />
        </MemoryRouter>
      </HelmetProvider>,
    );

  it("has one apply button and the two contact links, nothing else", () => {
    renderPage();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: en.volunteer.hero.apply })).toBeTruthy();

    const whatsapp = screen.getByRole("link", { name: /WhatsApp/ });
    expect(whatsapp.getAttribute("href")).toBe("https://wa.me/9779768630501");
    const email = screen.getByRole("link", { name: /inquiry@jawafdehi\.org/ });
    expect(email.getAttribute("href")).toBe("mailto:inquiry@jawafdehi.org");

    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.some((h) => /github|discord/i.test(h))).toBe(false);
  });

  it("has the new strings in both languages", () => {
    for (const locale of [en, ne]) {
      for (const k of ["apply", "questions", "whatsapp", "emailLabel"] as const) {
        expect(locale.volunteer.hero[k]).toBeTruthy();
      }
    }
  });
});
