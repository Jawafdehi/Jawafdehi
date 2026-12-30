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

/** `image` with this credit. An emptied field drops its key, unless the stored value
 *  is one the form can't show (a schema.org object), which is left alone. */
export function withEntityImageCredit(image: object, credit: ImageCredit | null): object {
  const next: Record<string, unknown> = { ...image };
  const fields = { creditText: credit?.text, isBasedOn: credit?.url, license: credit?.license };
  for (const [key, value] of Object.entries(fields)) {
    if (value) next[key] = value;
    else if (typeof next[key] === "string") delete next[key];
  }
  return next;
}
