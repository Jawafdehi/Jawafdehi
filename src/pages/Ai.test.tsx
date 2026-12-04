import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import i18n from "@/i18n/config";
import en from "@/i18n/locales/en.json";
import ne from "@/i18n/locales/ne.json";
import Ai from "@/pages/Ai";

// The /ai page (formerly /mcp) is the connector's public documentation for the Claude and
// ChatGPT directory listings (JAW-52): install steps, sign-in, example prompts
// and a support contact, in both languages. On the redesigned page the example
// prompts are the "questions" carousel and sign-in/help are McpAccess.

const renderPage = (path = "/ai/") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HelmetProvider>
        <MemoryRouter initialEntries={[path]}>
          <Ai />
        </MemoryRouter>
      </HelmetProvider>
    </QueryClientProvider>,
  );

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("ne");
});

describe("Ai page", () => {
  it.each(["en", "ne"] as const)("shows at least three example prompts in %s", async (lng) => {
    await i18n.changeLanguage(lng);
    renderPage();
    // Counted on the rendered page, not in the locale file: the carousel gives
    // every question its own labelled button, so a carousel that stopped
    // rendering them fails here.
    const section = document.getElementById("questions") as HTMLElement;
    const items = (lng === "en" ? en : ne).mcp.questions.items;
    const rendered = items.filter(
      ({ question }: { question: string }) => within(section).queryByRole("button", { name: question }) !== null,
    );
    expect(rendered.length).toBeGreaterThanOrEqual(3);
  });

  it("links the support email, the feedback page and the privacy section", async () => {
    await i18n.changeLanguage("en");
    renderPage();
    // Help and the pilot's contact both carry it; every one must be a mailto.
    const emails = screen.getAllByRole("link", { name: "inquiry@jawafdehi.org" });
    expect(emails.length).toBeGreaterThan(0);
    for (const link of emails) expect(link.getAttribute("href")).toBe("mailto:inquiry@jawafdehi.org");
    expect(screen.getByRole("link", { name: en.mcp.support.feedbackLink }).getAttribute("href")).toBe(
      "/feedback/",
    );
    expect(screen.getByRole("link", { name: en.mcp.signIn.privacyLink }).getAttribute("href")).toBe(
      "/privacy/#ai-assistants",
    );
  });

  it("no longer tells ChatGPT users to turn on developer mode", () => {
    expect(en.mcp.connect.clients.chatgpt.steps.join(" ").toLowerCase()).not.toContain("developer mode");
    expect(ne.mcp.connect.clients.chatgpt.steps.join(" ")).not.toContain("डेभलपर मोड");
  });

  it("says every tool needs a free account, and never that none is needed", () => {
    // JAW-42/JAW-52: the connector needs sign-in.
    expect(en.mcp.signIn.body).toContain("free Jawafdehi account");
    for (const text of [en.mcp.meta.description, ...en.mcp.connect.clients.chatgpt.steps]) {
      expect(text.toLowerCase()).not.toContain("no account");
      expect(text).not.toContain("No authentication");
    }
  });

  it("has the same example count in both languages", () => {
    expect(ne.mcp.questions.items).toHaveLength(en.mcp.questions.items.length);
  });

  it("puts the platform chooser right under the headline, above the explainer", async () => {
    await i18n.changeLanguage("en");
    renderPage();
    const headline = screen.getByRole("heading", { level: 1, name: en.mcp.hero.title });
    const chooser = screen.getByRole("heading", { level: 2, name: en.ai.choose.title });
    const overview = document.getElementById("overview") as HTMLElement;
    expect(headline.compareDocumentPosition(chooser) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chooser.compareDocumentPosition(overview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(["en", "ne"] as const)("names every tile in %s", async (lng) => {
    await i18n.changeLanguage(lng);
    renderPage();
    const locale = lng === "en" ? en : ne;
    const section = document.getElementById("choose") as HTMLElement;
    expect(within(section).getByRole("link", { name: new RegExp(`^${locale.ai.platforms.web.name} `) }).getAttribute("href")).toBe(
      "https://chat.jawafdehi.org",
    );
    for (const key of ["claudeWeb", "claudeMobile", "chatgptWeb", "chatgptAndroid", "gemini", "geminiMobile", "claudeCode", "codex"] as const) {
      expect(within(section).getByRole("button", { name: new RegExp(`^${locale.ai.platforms[key].name} ${locale.ai.platforms[key].where}`) })).toBeTruthy();
    }
  });

  it("opens Claude's tested steps from its tile", async () => {
    await i18n.changeLanguage("en");
    renderPage();
    const tile = screen.getByRole("button", { name: /^Claude — Web claude.ai and the desktop app/ });
    expect(tile.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(tile);
    expect(tile.getAttribute("aria-expanded")).toBe("true");
    const panel = screen.getByRole("region", { name: "Setup for Claude — Web" });
    expect(within(panel).getByText(en.mcp.connect.clients.claude.steps[0])).toBeTruthy();
  });

  it.each(["en", "ne"] as const)("shows Gemini's tested steps, the server URL and its limits in %s", async (lng) => {
    await i18n.changeLanguage(lng);
    const locale = lng === "en" ? en : ne;
    renderPage("/ai/?platform=gemini");
    const panel = screen.getByRole("region", { name: locale.ai.panelLabel.replace("{{name}}", "Gemini — Web") });
    const gemini = locale.mcp.connect.clients.gemini;
    for (const step of gemini.steps) expect(within(panel).getByText(step)).toBeTruthy();
    expect(within(panel).getByText(gemini.after)).toBeTruthy();
    expect(within(panel).getByText(gemini.important)).toBeTruthy();
    expect(within(panel).getAllByText("https://api.jawafdehi.org/mcp").length).toBeGreaterThan(0);
    // Product names and on-screen labels stay in English in both languages,
    // so a reader can match them to Gemini's own UI.
    for (const label of ["Customize", "Connectors", "+ Custom", "Next", "Agree and continue", "Custom apps", "@Jawafdehi"]) {
      expect(gemini.steps.join(" ") + gemini.after).toContain(label);
    }
    expect(within(panel).getByRole("button", { name: locale.ai.videos.play.replace("{{title}}", locale.ai.videos.gemini) })).toBeTruthy();
  });

  it("scrolls to the chosen platform's setup and focuses its heading, instantly under reduced motion", async () => {
    await i18n.changeLanguage("en");
    const scrolled: Array<{ text: string | null; options: ScrollIntoViewOptions | boolean | undefined }> = [];
    const original = Element.prototype.scrollIntoView;
    const originalMatch = window.matchMedia;
    Element.prototype.scrollIntoView = function (options?: ScrollIntoViewOptions | boolean) {
      scrolled.push({ text: this.textContent, options });
    };
    window.matchMedia = ((query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    })) as unknown as typeof window.matchMedia;
    try {
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /^Gemini — Web / }));
      const heading = await screen.findByRole("heading", { level: 3, name: "Gemini — Web" });
      await waitFor(() => expect(scrolled.length).toBe(1));
      expect(scrolled[0]).toEqual({ text: "Gemini — Web", options: { behavior: "auto", block: "start" } });
      expect(document.activeElement).toBe(heading);
    } finally {
      Element.prototype.scrollIntoView = original;
      window.matchMedia = originalMatch;
    }
  });

  it("scrolls smoothly to the setup on a direct load of ?platform=", async () => {
    await i18n.changeLanguage("en");
    const scrolled: Array<ScrollIntoViewOptions | boolean | undefined> = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = (options?: ScrollIntoViewOptions | boolean) => {
      scrolled.push(options);
    };
    try {
      renderPage("/ai/?platform=claudeMobile");
      await waitFor(() => expect(scrolled).toEqual([{ behavior: "smooth", block: "start" }]));
      expect(document.activeElement?.textContent).toBe(en.ai.platforms.claudeMobile.name);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it("opens the Claude Code commands from its tile, like the other platforms", async () => {
    await i18n.changeLanguage("en");
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^Claude Code Terminal/ }));
    const panel = screen.getByRole("region", { name: "Setup for Claude Code" });
    expect(within(panel).getByText(en.mcp.connect.clients.claudeCode.steps[0])).toBeTruthy();
  });

  it("shows the Claude mobile demo as a vertical click-to-play video, with no iframe until played", async () => {
    await i18n.changeLanguage("en");
    renderPage("/ai/?platform=claudeMobile");
    const panel = screen.getByRole("region", { name: "Setup for Claude — iOS / Android" });
    const play = within(panel).getByRole("button", { name: `Play video: ${en.ai.videos.claudeMobile}` });
    expect(play.parentElement!.className).toContain("aspect-[9/16]");
    expect(panel.querySelector("iframe")).toBeNull();
    expect(within(panel).getByRole("link", { name: /Watch all videos/ }).getAttribute("href")).toBe(
      "https://www.youtube.com/playlist?list=PLOlldwJP4R3U",
    );
  });

  it.each(["en", "ne"] as const)("shows the Claude app's own setup steps, from its demo, in %s", async (lng) => {
    await i18n.changeLanguage(lng);
    const locale = lng === "en" ? en : ne;
    renderPage("/ai/?platform=claudeMobile");
    const panel = screen.getByRole("region", { name: locale.ai.panelLabel.replace("{{name}}", locale.ai.platforms.claudeMobile.name) });
    const steps = locale.mcp.connect.clients.claudeMobile;
    for (const step of steps.steps) expect(within(panel).getByText(step)).toBeTruthy();
    expect(within(panel).getAllByText("https://api.jawafdehi.org/mcp").length).toBeGreaterThan(0);
    for (const label of ["Connectors", "Add custom connector", "Sign in now", "Register automatically", "Set all tools", "Always", "@Jawafdehi"]) {
      expect(steps.steps.join(" ") + steps.after).toContain(label);
    }
  });

  it.each([
    ["chatgptAndroid", "chatgptMobile"],
    ["geminiMobile", "geminiMobile"],
  ] as const)("points %s to the web setup and shows its phone demo", async (key, video) => {
    await i18n.changeLanguage("en");
    renderPage(`/ai/?platform=${key}`);
    const panel = screen.getByRole("region", { name: `Setup for ${en.ai.platforms[key].name}` });
    for (const line of en.ai.platforms[key].body) expect(within(panel).getByText(line)).toBeTruthy();
    expect(within(panel).getByRole("button", { name: `Play video: ${en.ai.videos[video]}` })).toBeTruthy();
  });
});
