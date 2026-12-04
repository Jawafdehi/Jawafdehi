import { describe, expect, it } from "vitest";

import en from "@/i18n/locales/en.json";
import ne from "@/i18n/locales/ne.json";
import { AI_PLATFORMS, mcpRedirectTarget, selectedPlatform } from "@/lib/ai-platforms";

describe("AI_PLATFORMS", () => {
  it("lists the platforms in order", () => {
    expect(AI_PLATFORMS.map((p) => p.key)).toEqual([
      "web",
      "claudeWeb",
      "claudeMobile",
      "chatgptWeb",
      "chatgptAndroid",
      "gemini",
      "geminiMobile",
      "claudeCode",
      "codex",
    ]);
  });

  it("opens our own chat straight from its tile", () => {
    expect(AI_PLATFORMS[0]).toMatchObject({ status: "open", href: "https://chat.jawafdehi.org" });
  });

  it("gives steps where the app adds the server itself, and 'set up on the web' where it can't", () => {
    const byKey = Object.fromEntries(AI_PLATFORMS.map((p) => [p.key, p]));
    for (const key of ["claudeWeb", "claudeMobile", "chatgptWeb", "gemini"]) {
      const client = byKey[key].client!;
      expect(en.mcp.connect.clients[client].steps.length).toBeGreaterThan(0);
    }
    expect(byKey.claudeMobile).toMatchObject({ status: "steps", client: "claudeMobile" });
    expect(byKey.chatgptAndroid.status).toBe("viaWeb");
    expect(byKey.geminiMobile.status).toBe("viaWeb");
  });

  it("shows each of the six playlist demos once, phone recordings as vertical", () => {
    const videos = AI_PLATFORMS.flatMap((p) => (p.video ? [[p.key, p.video] as const] : []));
    expect(Object.fromEntries(videos.map(([key, v]) => [key, v.id]))).toEqual({
      claudeWeb: "TtLjD-Lh-vM",
      claudeMobile: "rslWS63vbb0",
      chatgptWeb: "n-cmLmF0Elc",
      chatgptAndroid: "8IOcU3jWKh0",
      gemini: "lRlN1xYCp78",
      geminiMobile: "hozC8bukfgE",
    });
    for (const [key, v] of videos) expect(Boolean(v.vertical)).toBe(/Mobile|Android/.test(key));
  });

  it.each([["en", en], ["ne", ne]] as const)("has a title and length for every demo in %s", (_lng, locale) => {
    const strings = locale.ai.videos as Record<string, string>;
    for (const { video } of AI_PLATFORMS) {
      if (!video) continue;
      expect(strings[video.key]).toBeTruthy();
      expect(strings[`${video.key}Length`]).toMatch(/^[0-9०-९]+:[0-9०-९]{2}$/);
    }
  });

  it.each([["en", en], ["ne", ne]] as const)("has a name, place and (where needed) body in %s", (_lng, locale) => {
    for (const platform of AI_PLATFORMS) {
      const copy = locale.ai.platforms[platform.key as keyof typeof locale.ai.platforms] as {
        name: string;
        where: string;
        body?: string[];
      };
      expect(copy.name).toBeTruthy();
      expect(copy.where).toBeTruthy();
      if (platform.status === "viaWeb" || platform.status === "notYet") expect(copy.body?.length).toBeGreaterThan(0);
    }
  });
});

describe("selectedPlatform", () => {
  it("selects platforms with a panel, never the plain-link tile or an unknown key", () => {
    expect(selectedPlatform("gemini")?.key).toBe("gemini");
    expect(selectedPlatform("web")).toBeNull();
    expect(selectedPlatform("nope")).toBeNull();
    expect(selectedPlatform(null)).toBeNull();
  });
});

describe("mcpRedirectTarget", () => {
  it.each([
    ["", "/ai/"],
    ["?", "/ai/"],
    ["?platform=gemini", "/ai/?platform=gemini"],
  ])("%s → %s", (search, to) => {
    expect(mcpRedirectTarget(search)).toBe(to);
  });
});
