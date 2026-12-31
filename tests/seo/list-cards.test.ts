// SPDX-License-Identifier: Hippocratic-3.0
// The lazy /lists/ pages' share cards (src/data/list-cards.json), held to the
// same rules as the page cards: drawn, at 1200x630, each with its own picture.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import listCards from "@/data/list-cards.json";
import pageCards from "@/data/page-cards.json";
import { listCard, type ListCardSlug } from "@/utils/list-cards";
import { SITE_URL } from "@/utils/seo";

function jpegSize(bytes: Buffer): { width: number; height: number } {
  let i = 2;
  while (i < bytes.length) {
    const marker = bytes[i + 1];
    const length = bytes.readUInt16BE(i + 2);
    if (marker === 0xc0 || marker === 0xc2) {
      return { height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
    }
    i += 2 + length;
  }
  throw new Error("no SOF segment");
}

const slugs = listCards.cards.map((c) => c.slug) as ListCardSlug[];

describe("list share cards", () => {
  it.each(slugs)("%s has its drawn image in public/, at 1200x630", (slug) => {
    const { imageUrl, imageWidth, imageHeight } = listCard(slug);
    const file = resolve(process.cwd(), "public", imageUrl.replace(`${SITE_URL}/`, ""));
    expect(existsSync(file)).toBe(true);
    expect(jpegSize(readFileSync(file))).toEqual({ width: imageWidth, height: imageHeight });
  });

  it("shares no slug with a page card", () => {
    const pageSlugs = new Set(pageCards.cards.map((c) => c.slug));
    for (const slug of slugs) expect(pageSlugs.has(slug), slug).toBe(false);
  });
});
