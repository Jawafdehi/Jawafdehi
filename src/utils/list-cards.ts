// SPDX-License-Identifier: Hippocratic-3.0
// Share-card props for the lazy /lists/ pages, from src/data/list-cards.json.
// The same shape and output as pageCard() (src/utils/page-cards.ts), but kept in
// its own file so the cards load with the list page's chunk, not the entry
// bundle that page-cards.json ships in.
import listCards from "@/data/list-cards.json";

import { PAGE_CARD_HEIGHT, PAGE_CARD_WIDTH } from "./page-cards";
import { SITE_URL } from "./seo";

export type ListCardSlug = (typeof listCards.cards)[number]["slug"];

export function listCard(slug: ListCardSlug) {
  const card = listCards.cards.find((c) => c.slug === slug);
  if (!card) throw new Error(`no share card for ${slug}`);
  return {
    imageUrl: `${SITE_URL}/assets/og/${card.slug}.jpg`,
    imageAlt: `${card.title.join("")}. ${card.sub}`,
    imageWidth: PAGE_CARD_WIDTH,
    imageHeight: PAGE_CARD_HEIGHT,
  };
}
