import { describe, expect, it } from "vitest";

import en from "@/i18n/locales/en.json";
import ne from "@/i18n/locales/ne.json";
import { AI_PLATFORMS, mcpRedirectTarget, selectedPlatform } from "@/lib/ai-platforms";

describe("AI_PLATFORMS", () => {
  it("lists the six platforms in order", () => {
    expect(AI_PLATFORMS.map((p) => p.key)).toEqual([
      "web",
      "claudeWeb",
      "claudeMobile",
      "chatgptWeb",
      "chatgptAndroid",
      "gemini",
      "claudeCode",
      "codex",
    ]);
  });

  it("opens our own chat straight from its tile", () => {
    expect(AI_PLATFORMS[0]).toMatchObject({ status: "open", href: "https://chat.jawafdehi.org" });
  });

  it("gives steps only where tested steps exist, and says 'not yet' for ChatGPT Android", () => {
    const byKey = Object.fromEntries(AI_PLATFORMS.map((p) => [p.key, p]));
    for (const key of ["claudeWeb", "chatgptWeb", "gemini"]) {
      const client = byKey[key].client!;
      expect(en.mcp.connect.clients[client].steps.length).toBeGreaterThan(0);
    }
    expect(byKey.chatgptAndroid.status).toBe("notYet");
    expect(byKey.gemini).toMatchObject({ status: "steps", client: "gemini" });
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
