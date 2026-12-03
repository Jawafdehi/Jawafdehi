// Relative imports, not "@/": worker.ts imports this file, and the Worker bundle
// has no vite alias (tests/ssr/worker-import-graph.test.ts).
import consultationCards from "../../data/consultation-cards.json";
import { SITE_URL, SOCIAL_IMAGE_HEIGHT, SOCIAL_IMAGE_WIDTH } from "../../utils/seo";

interface ShareCard {
  slug: string;
  file: string;
  /** The page's path without slashes, e.g. "consultations/<slug>". */
  path: string;
  title: string[];
  sub: string;
  share: { title: string; description: string };
}

/**
 * The share card of a consultation page, by its path, or null when it has none.
 * The pages are client-rendered, so worker.ts injects the same card for
 * crawlers and the page hands it to its own <Seo>: both agree on the image.
 */
export function shareCardForPath(path: string) {
  const key = path.replace(/^\/+|\/+$/g, "");
  const card = (consultationCards.cards as ShareCard[]).find((c) => c.path === key);
  if (!card) return null;
  return {
    path: card.path,
    share: card.share,
    imageUrl: `${SITE_URL}/${card.file}`,
    // The card's own words, so the alt always says what the picture says.
    imageAlt: `${card.title.join("")}. ${card.sub.replace(/\s*\n\s*/g, " ")}`,
    imageWidth: SOCIAL_IMAGE_WIDTH,
    imageHeight: SOCIAL_IMAGE_HEIGHT,
  };
}

/** Just the <Seo> image props of shareCardForPath, or none. */
export function shareImageForPath(path: string) {
  const card = shareCardForPath(path);
  if (!card) return {};
  const { imageUrl, imageAlt, imageWidth, imageHeight } = card;
  return { imageUrl, imageAlt, imageWidth, imageHeight };
}
