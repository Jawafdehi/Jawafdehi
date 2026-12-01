// The platforms on /ai's "Choose a platform" chooser, in display order, and
// what each one's tile opens. Kept as data, apart from the page, so the tests
// can pin the rules: which platforms have tested steps, which open our own
// chat, and which honestly say "not yet".
import { CHAT_URL } from "./external-links";

/**
 * - `open`: no setup; the tile is a link straight to the service (our chat).
 * - `steps`: tested setup steps, the ones the old /mcp page carried
 *   (`mcp.connect.clients.<client>`).
 * - `viaWeb`: works, but is set up once on the platform's website; the panel
 *   says how, then points to the web steps.
 * - `notYet`: no working path today. The panel says so and offers our chat
 *   instead; it never invents steps.
 */
export type PlatformStatus = "open" | "steps" | "viaWeb" | "notYet";

export type PlatformLogo = "jawafdehi" | "claude" | "openai" | "gemini";

export type AiPlatform = {
  /** Also the `?platform=` value, so a tile's setup can be linked to. */
  key: string;
  logo: PlatformLogo;
  status: PlatformStatus;
  /** For `open`: where the tile goes. */
  href?: string;
  /** For `steps` and `viaWeb`: the client whose tested steps apply. */
  client?: "claude" | "chatgpt" | "claudeCode" | "codex";
};

export const AI_PLATFORMS: readonly AiPlatform[] = [
  { key: "web", logo: "jawafdehi", status: "open", href: CHAT_URL },
  { key: "claudeWeb", logo: "claude", status: "steps", client: "claude" },
  { key: "claudeMobile", logo: "claude", status: "viaWeb", client: "claude" },
  { key: "chatgptWeb", logo: "openai", status: "steps", client: "chatgpt" },
  { key: "chatgptAndroid", logo: "openai", status: "notYet" },
  { key: "gemini", logo: "gemini", status: "notYet" },
  // Developer tools: the same tested steps the old /mcp page's tabs carried.
  { key: "claudeCode", logo: "claude", status: "steps", client: "claudeCode" },
  { key: "codex", logo: "openai", status: "steps", client: "codex" },
];

/** The platform a `?platform=` value names, or null for none/unknown. Only
 * platforms with a setup panel can be selected; `open` ones are plain links. */
export function selectedPlatform(value: string | null | undefined): AiPlatform | null {
  if (!value) return null;
  return AI_PLATFORMS.find((p) => p.key === value && p.status !== "open") ?? null;
}

/** /mcp moved to /ai: the old address, with or without its slash, and its
 * query string, lands on the new page. */
export function mcpRedirectTarget(search: string): string {
  return `/ai/${search && search !== "?" ? search : ""}`;
}
