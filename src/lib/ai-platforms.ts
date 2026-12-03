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
  client?: "claude" | "claudeMobile" | "chatgpt" | "gemini" | "claudeCode" | "codex";
  /** A demo on the Jawafdehi Initiative YouTube channel, shown in the panel. */
  video?: DemoVideo;
};

/** `key` names the ai.videos.<key> title and <key>Length strings. Phone
 * recordings are `vertical` (9:16). */
export type DemoVideo = {
  id: string;
  key: "claude" | "chatgpt" | "gemini" | "claudeMobile" | "chatgptMobile" | "geminiMobile";
  vertical?: boolean;
};

// The six demos in the "Jawafdehi + AI" playlist, one per tile.
const CLAUDE_DEMO: DemoVideo = { id: "TtLjD-Lh-vM", key: "claude" };
const CLAUDE_MOBILE_DEMO: DemoVideo = { id: "rslWS63vbb0", key: "claudeMobile", vertical: true };
const CHATGPT_DEMO: DemoVideo = { id: "n-cmLmF0Elc", key: "chatgpt" };
const CHATGPT_MOBILE_DEMO: DemoVideo = { id: "8IOcU3jWKh0", key: "chatgptMobile", vertical: true };
const GEMINI_DEMO: DemoVideo = { id: "lRlN1xYCp78", key: "gemini" };
const GEMINI_MOBILE_DEMO: DemoVideo = { id: "hozC8bukfgE", key: "geminiMobile", vertical: true };

/** The "Jawafdehi + AI" playlist: every demo video. */
export const AI_PLAYLIST_URL = "https://www.youtube.com/playlist?list=PLOlldwJP4R3U";

export const AI_PLATFORMS: readonly AiPlatform[] = [
  { key: "web", logo: "jawafdehi", status: "open", href: CHAT_URL },
  { key: "claudeWeb", logo: "claude", status: "steps", client: "claude", video: CLAUDE_DEMO },
  // The Claude app adds connectors itself (shown in its demo).
  { key: "claudeMobile", logo: "claude", status: "steps", client: "claudeMobile", video: CLAUDE_MOBILE_DEMO },
  { key: "chatgptWeb", logo: "openai", status: "steps", client: "chatgpt", video: CHATGPT_DEMO },
  // The ChatGPT and Gemini apps use a server added on the web (their demos).
  { key: "chatgptAndroid", logo: "openai", status: "viaWeb", video: CHATGPT_MOBILE_DEMO },
  { key: "gemini", logo: "gemini", status: "steps", client: "gemini", video: GEMINI_DEMO },
  { key: "geminiMobile", logo: "gemini", status: "viaWeb", video: GEMINI_MOBILE_DEMO },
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
