// SPDX-License-Identifier: Hippocratic-3.0
import { describe, expect, it } from "vitest";

import {
  caseCardUrl,
  caseShareImage,
  RECORD_CARD_HEIGHT,
  RECORD_CARD_WIDTH,
  seriesCardUrl,
  SOCIAL_IMAGE_URL,
} from "./seo";

// Fictional slugs, per this repo's fixture rule.
const UPDATED = "2026-11-28T23:22:03.975227+00:00";
const V = `?v=${Math.floor(Date.parse(UPDATED) / 1000).toString(36)}`;

describe("record share-card URLs", () => {
  it("live on this origin under /assets/og/{case,series}/", () => {
    expect(caseCardUrl("namuna-case")).toBe("https://jawafdehi.org/assets/og/case/namuna-case.jpg");
    expect(seriesCardUrl("namuna-affair")).toBe(
      "https://jawafdehi.org/assets/og/series/namuna-affair.jpg",
    );
  });

  it("carry the record's updated_at, so a changed record is a new image URL for scrapers", () => {
    expect(caseCardUrl("namuna-case", UPDATED)).toBe(
      `https://jawafdehi.org/assets/og/case/namuna-case.jpg${V}`,
    );
    expect(seriesCardUrl("namuna-affair", UPDATED)).toBe(
      `https://jawafdehi.org/assets/og/series/namuna-affair.jpg${V}`,
    );
    expect(caseCardUrl("namuna-case", "not a date")).toBe(
      "https://jawafdehi.org/assets/og/case/namuna-case.jpg",
    );
  });
});

describe("caseShareImage", () => {
  const uploaded = {
    slug: "namuna-case",
    state: "PUBLISHED",
    updated_at: UPDATED,
    banner_url: "",
    thumbnail_url: "",
    banner: null,
    thumbnail: { src: "https://s3.jawafdehi.org/case_uploads/abc.webp" },
  };

  it("gives a published case its composed card, with the card's known size", () => {
    expect(caseShareImage(uploaded)).toEqual({
      imageUrl: `https://jawafdehi.org/assets/og/case/namuna-case.jpg${V}`,
      imageWidth: RECORD_CARD_WIDTH,
      imageHeight: RECORD_CARD_HEIGHT,
      // The uploaded picture is still found, for structured data.
      photoUrl: "https://s3.jawafdehi.org/case_uploads/abc.webp",
    });
  });

  it("keeps an unpublished case on its own picture (the API has no card for it)", () => {
    const shared = caseShareImage({ ...uploaded, state: "IN_REVIEW" });
    expect(shared.imageUrl).toBe("https://s3.jawafdehi.org/case_uploads/abc.webp");
    expect(shared.imageWidth).toBeUndefined();
  });

  it("falls back to the site banner when an unpublished case has no picture", () => {
    expect(caseShareImage({ ...uploaded, state: "IN_REVIEW", thumbnail: null }).imageUrl).toBe(
      SOCIAL_IMAGE_URL,
    );
  });

  it("prefers the legacy URL fields, then the banner, then the thumbnail, for the photo", () => {
    expect(
      caseShareImage({
        ...uploaded,
        banner_url: "https://example.org/legacy.jpg",
        banner: { src: "https://s3.jawafdehi.org/case_uploads/banner.webp" },
      }).photoUrl,
    ).toBe("https://example.org/legacy.jpg");
    expect(
      caseShareImage({ ...uploaded, banner: { src: "https://s3.jawafdehi.org/case_uploads/banner.webp" } })
        .photoUrl,
    ).toBe("https://s3.jawafdehi.org/case_uploads/banner.webp");
  });

  it("never builds a card URL from a slug outside Django's slug shape", () => {
    const shared = caseShareImage({ ...uploaded, slug: "../x" });
    expect(shared.imageUrl).not.toContain("/assets/og/case/");
  });
});
