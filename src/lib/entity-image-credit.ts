// Kept out of entity-jsonld.ts, which every page loads up front.
import { ENTITY_IMAGE_KEY, entityImageUrl } from "@/lib/entity-jsonld";
import type { ImageCredit } from "@/types/jds";

// The credit on the picture entityImageUrl() resolves to, or null. The source page
// is schema.org `isBasedOn`; `license` is shown as written.
export function entityImageCredit(
  rec: Record<string, unknown> | null | undefined,
): ImageCredit | null {
  const url = entityImageUrl(rec);
  if (!url) return null;
  const image = [rec?.[ENTITY_IMAGE_KEY], rec?.logo]
    .flat()
    .find((v) => entityImageUrl({ [ENTITY_IMAGE_KEY]: v }) === url);
  if (!image || typeof image !== "object") return null;
  const o = image as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const credit = { text: str(o.creditText), url: str(o.isBasedOn), license: str(o.license) };
  return credit.text || credit.url || credit.license ? credit : null;
}

/** `image` with this credit; an emptied field drops its key. */
export function withEntityImageCredit(image: object, credit: ImageCredit | null): object {
  return {
    ...image,
    creditText: credit?.text || undefined,
    isBasedOn: credit?.url || undefined,
    license: credit?.license || undefined,
  };
}
