import { stripMarkdown } from "./markdown";

export const SITE_URL = "https://jawafdehi.org";

// The organisation's name, settled 2026-08-11: **Jawafdehi Initiative**, on
// every surface. It was spelled six different ways — "Jawafdehi Nepal" here,
// "Jawafdehi Initiative" on YouTube/LinkedIn/TikTok/Linktree, "Jawafdehi |
// जवाफदेही" on X, "Jawafdehi.org" on Discord, bare "Jawafdehi" in our own
// <title> tags, and "जवाफदेही नेपाल" in the Nepali footer.
//
// "Jawafdehi Initiative" is also the registered English name (singular, never
// "Initiatives") per board consensus 2026-07-01, so this aligns the site with
// the legal name and with the four platforms that already used it.
export const SITE_NAME = "Jawafdehi Initiative";

// The Nepali name, standardised by the same board consensus: दीर्घ ही (not
// जवाफदेहि), श (not सि), भ (not व). Used where a field has room for an alternate
// name — JSON-LD alternateName, the Nepali footer — rather than appended to
// SITE_NAME, which would double the length of every <title>.
//
// Careful with any search-and-replace near this string. "जवाफदेही नेपाल" appears
// inside ordinary Nepali prose in ne.json ("जवाफदेही नेपालीहरूद्वारा निर्मित" —
// built by Nepalis; "जवाफदेही नेपाल र विश्वभर" — in Nepal and worldwide) where it
// is not the organisation's name at all. Same trap as जवाफदेहिता, the ordinary
// noun for accountability, which must never be "corrected" to जवाफदेही.
export const SITE_NAME_NEPALI = "जवाफदेही इनिशिएटिभ";
// The canonical descriptor, from the same doc. 140 chars — the "Long" cut, which
// every field on this site can hold. Do not paraphrase it: the branding audit
// found five paraphrases live simultaneously, two of them in this repo.
export const SITE_DESCRIPTION =
  "Nepal's digital archive of public accountability. Corruption cases, court records and public documents, structured into who, what, and when.";
export const SOCIAL_IMAGE_URL = `${SITE_URL}/assets/social-preview.png`;

// The composed author share card: an author's photograph, their name in both
// scripts and their role on the site's navy/crimson ground. Rendered by the
// platform API (cases/og_cards.py) and proxied by the Worker under THIS origin,
// so the og:image URL stays on jawafdehi.org and is covered by this site's
// robots.txt rather than a managed one.
//
// Defined here rather than inline in each caller because both renderers need the
// identical URL: <Seo> on the author page, and the Worker's head injection for
// crawlers (which never run the app). A mismatch would mean a scraper and a
// browser disagreeing about the page's own image.
export const AUTHOR_CARD_WIDTH = 1200;
export const AUTHOR_CARD_HEIGHT = 630;

export function authorCardUrl(slug: string): string {
  return `${SITE_URL}/assets/og/author/${encodeURIComponent(slug)}.jpg`;
}

// The composed share cards of case and series pages: the record's own picture
// with its title set over it and the Jawafdehi mark, a 1200x630 JPEG rendered
// by the platform API (cases/record_og_cards.py) and proxied by the Worker
// under /assets/og/{case,series}/<slug>.jpg, exactly as the author card is.
//
// Before these, every case and series unfurled as the site banner: the page's
// og:image read only the deprecated banner_url/thumbnail_url text fields, while
// uploaded images live in `banner`/`thumbnail` (and are WebP, which WhatsApp
// and LinkedIn unfurl unreliably).
//
// `?v=` carries the record's updated_at, so a new picture or a corrected title
// is a new image URL: scrapers (Facebook, WhatsApp) cache an og:image by URL
// for weeks and would otherwise keep showing the old card. The Worker drops the
// query when it calls the API.
export const RECORD_CARD_WIDTH = 1200;
export const RECORD_CARD_HEIGHT = 630;

// Django's <slug:slug>, the only shape these routes take. Checked by the Worker
// too, so a `..` segment can never normalise into a different API path.
export const RECORD_CARD_SLUG = /^[A-Za-z0-9_-]+$/;

function cardVersion(updatedAt: string | null | undefined): string {
  const ms = updatedAt ? Date.parse(updatedAt) : Number.NaN;
  return Number.isFinite(ms) ? `?v=${Math.floor(ms / 1000).toString(36)}` : "";
}

export function caseCardUrl(slug: string, updatedAt?: string | null): string {
  return `${SITE_URL}/assets/og/case/${encodeURIComponent(slug)}.jpg${cardVersion(updatedAt)}`;
}

export function seriesCardUrl(slug: string, updatedAt?: string | null): string {
  return `${SITE_URL}/assets/og/series/${encodeURIComponent(slug)}.jpg${cardVersion(updatedAt)}`;
}

/** The case fields that decide its share image. */
export interface CaseShareImageSource {
  slug?: string | null;
  state?: string | null;
  updated_at?: string | null;
  banner_url?: string | null;
  thumbnail_url?: string | null;
  banner?: { src?: string | null } | null;
  thumbnail?: { src?: string | null } | null;
}

/**
 * A case page's share image, shared by CaseDetail.tsx and the Worker's head
 * fallback so a scraper sees the same image whichever one served the page.
 *
 * - `imageUrl`: the composed card for a PUBLISHED case (the API has no card for
 *   a provisional IN_REVIEW case and 404s it); otherwise the case's own
 *   picture, else the site banner. Width/height are set only for the card,
 *   whose size is known.
 * - `photoUrl`: the case's own picture (legacy URL fields first, then the
 *   uploaded images), or null. Structured data takes this rather than the card:
 *   a schema.org `image` should be the subject, not a composition.
 */
export function caseShareImage(
  caseData: CaseShareImageSource,
  mediaBase = SITE_URL,
): { imageUrl: string; imageWidth?: number; imageHeight?: number; photoUrl: string | null } {
  const photoUrl =
    previewImageUrl(caseData.banner_url, mediaBase) ||
    previewImageUrl(caseData.thumbnail_url, mediaBase) ||
    previewImageUrl(caseData.banner?.src, mediaBase) ||
    previewImageUrl(caseData.thumbnail?.src, mediaBase);
  const slug = (caseData.slug ?? "").trim();
  if (caseData.state === "PUBLISHED" && RECORD_CARD_SLUG.test(slug)) {
    return {
      imageUrl: caseCardUrl(slug, caseData.updated_at),
      imageWidth: RECORD_CARD_WIDTH,
      imageHeight: RECORD_CARD_HEIGHT,
      photoUrl,
    };
  }
  return { imageUrl: photoUrl || SOCIAL_IMAGE_URL, photoUrl };
}

// Language signals. This site is Nepali-first: index.html declares
// <html lang="ne">, and the prerendered HTML that crawlers and social scrapers
// fetch is the Nepali copy. Nine pages nonetheless declared og:locale as
// en_US, so every scraper was told the opposite of what the markup said.
//
// og:locale holds exactly one value. Additional languages belong in
// og:locale:alternate, which may repeat — never emit two og:locale tags.
export const OG_LOCALE_NEPALI = "ne_NP";
export const OG_LOCALE_ENGLISH = "en_US";

// The og:locale / og:locale:alternate pair for a page.
//
// Pass the reader's active language on pages that translate their own copy, so
// a share from an English session describes itself as English. Call it with no
// argument on pages whose copy does not switch: they get the Nepali-first
// default, which is what a crawler sees regardless of any client-side toggle.
export function ogLocale(language?: string): { locale: string; alternate: string } {
  const isEnglish = language !== undefined && !language.startsWith("ne");
  return isEnglish
    ? { locale: OG_LOCALE_ENGLISH, alternate: OG_LOCALE_NEPALI }
    : { locale: OG_LOCALE_NEPALI, alternate: OG_LOCALE_ENGLISH };
}

export function absoluteUrl(value: string | null | undefined, base = SITE_URL): string | null {
  if (!value) return null;
  try {
    return new URL(value, base).toString();
  } catch {
    return null;
  }
}

export function previewImageUrl(value: string | null | undefined, base = SITE_URL): string | null {
  const url = absoluteUrl(value, base);
  if (!url) return null;

  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.toLowerCase();
    const isAdminUrl = pathname.includes("/admin/");
    const imageExtensionPattern = /\.(avif|gif|jpe?g|png|webp)$/i;
    const isImagePath = imageExtensionPattern.test(pathname);
    const hasImageQueryValue = [...parsed.searchParams.values()].some((paramValue) =>
      imageExtensionPattern.test(paramValue.split("?")[0].toLowerCase()),
    );

    return !isAdminUrl && (isImagePath || hasImageQueryValue) ? url : null;
  } catch {
    return null;
  }
}

export function truncateMeta(value: string | null | undefined, maxLength = 160): string {
  const cleaned = (value ?? "").replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

export function stripHtml(value: string | null | undefined): string {
  return (value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

/** The fields a case can offer a meta description, in the order they are tried. */
export interface CaseDescriptionSource {
  description?: string | null;
  short_description?: string | null;
  key_allegations?: readonly string[] | null;
}

/**
 * The meta description for a case, from whichever field actually has one.
 *
 * Shared because the two renderers disagreed. `CaseDetail.tsx` ended its chain
 * at `""` while `worker.ts` ended at a generic sentence, so the same case got a
 * description or not depending on whether the build had reached it yet. That was
 * survivable while case pages were never pre-rendered — the worker always
 * answered — and stopped being survivable the moment a static file started
 * shadowing it.
 *
 * ⚠️ `short_description` is in this chain because without it most of the archive
 * has no description at all. Measured against production on 2026-10-02: of 463
 * published cases, **379 have neither `description` nor `key_allegations`**, and
 * 452 have a `short_description`. Ending the chain early left 379 pages with an
 * empty `<meta name="description">`, and ending it at the generic sentence gave
 * 379 pages the SAME description — which is its own duplicate-content signal, on
 * exactly the pages that need to look distinct.
 *
 * It is tried AFTER the long fields rather than first, so no case that already
 * had a description gets a different one.
 */
export function caseMetaDescription(caseData: CaseDescriptionSource): string {
  const body = truncateMeta(stripMarkdown(stripHtml(caseData.description ?? "")));
  if (body) return body;

  const allegations = truncateMeta(
    (caseData.key_allegations ?? []).slice(0, 2).map((item) => String(item ?? "").trim()).filter(Boolean).join(". "),
  );
  if (allegations) return allegations;

  const summary = truncateMeta(stripMarkdown(stripHtml(caseData.short_description ?? "")));
  if (summary) return summary;

  return `A verified corruption and misconduct case documented by ${SITE_NAME}.`;
}

/** The fields a case's <title> is built from. */
export interface CaseTitleSource {
  title?: string | null;
  /** The caseworker-written English title, when there is one. */
  title_en?: string | null;
  /** Court-case @id IRIs, or the legacy "<court>:<number>" form (tolerated on read). */
  court_cases?: readonly string[] | null;
}

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

/** "०७१-CR-०१३९" → "071-CR-0139", upper-cased, so two spellings of one reference compare equal. */
function normalizeCaseRef(value: string): string {
  return value
    .replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)))
    .toUpperCase();
}

/** "https://jawafdehi.org/courtcase/kathmandudc/080-c4-2408" or "special:081-CR-0060" → "080-C4-2408". */
function courtCaseReference(ref: string): string | null {
  const trimmed = ref.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  const tail = trimmed.includes("/") ? trimmed.slice(trimmed.lastIndexOf("/") + 1) : trimmed;
  const number = tail.includes(":") ? tail.slice(tail.lastIndexOf(":") + 1) : tail;
  return number ? normalizeCaseRef(number) : null;
}

/**
 * The <title> of a case page: its title, plus the lead court-case number when
 * the title does not already carry it.
 *
 * Shared by `CaseDetail.tsx` and `worker.ts` for the same reason as
 * `caseMetaDescription`: two renderers produce this head, and a title that
 * depends on which one served the page is two titles.
 *
 * The court number is the one query nobody else answers. Someone holding a
 * charge sheet or a cause list searches "080-C4-2408", and no news article is
 * titled with it. Most of our titles end in the number already —
 * "… भ्रष्टाचार मुद्दा (075-CR-0282)" — and those are left alone; the ones that
 * do not ("Rabi Lamichhane Cooperative Fraud") gain it. The comparison folds
 * Devanagari digits and case, so a title written "०७१-CR-०१३९" is recognised as
 * already carrying 071-CR-0139 and is not given it twice.
 */
export function caseMetaTitle(caseData: CaseTitleSource): string {
  const nepali = (caseData.title ?? "").trim() || "Jawafdehi Case";
  // Both scripts when a caseworker has written an English title: someone
  // searching in English has nothing to match in a Devanagari-only title, and
  // the Nepali one stays first because it is the case's title and the page's
  // language.
  const english = (caseData.title_en ?? "").trim();
  const lead = (caseData.court_cases ?? []).map(courtCaseReference).find(Boolean) ?? null;
  const withLead = (title: string) =>
    !lead || normalizeCaseRef(title).includes(lead) ? `${title} | Jawafdehi` : `${title} (${lead}) | Jawafdehi`;

  const nepaliOnly = withLead(nepali);
  if (!english || english === nepali) return nepaliOnly;
  // ...but only when the pair fits. Our Nepali titles are long — a case title
  // routinely runs past 100 characters — and a result shows roughly the first
  // 60, so a 200-character "nepali · english" pair shows the Nepali and never
  // the English, while reading as stuffed. Past the budget the <title> keeps the
  // Nepali title whole. It is never shortened: the end of a Nepali title is
  // often its outcome (…लाई सफाई), and a cut title would keep the accusation
  // and lose the acquittal. The English title still reaches an English
  // searcher on such pages, as the banner's visible English line and the
  // JSON-LD alternativeHeadline.
  const bilingual = withLead(`${nepali} · ${english}`);
  return bilingual.length <= CASE_TITLE_BILINGUAL_BUDGET ? bilingual : nepaliOnly;
}

/**
 * The longest <title> that still carries both scripts. Above it the English
 * half adds length a result cannot show; see caseMetaTitle.
 */
export const CASE_TITLE_BILINGUAL_BUDGET = 120;

// The social card's intrinsic size. Emitted as og:image:width/height so scrapers
// can lay out the card before they have fetched the bytes. Only ever attached to
// an image we actually know the dimensions of — see buildHeadTags.
export const SOCIAL_IMAGE_WIDTH = 1200;
export const SOCIAL_IMAGE_HEIGHT = 630;

// One head tag, as data. The share metadata for a page used to be written out
// three times — once per page as JSX, once in worker.ts as an HTML string, and
// once as placeholders in index.html — so a tag added to one copy silently
// missed the others. (og:locale was fixed across 20 pages in #300 while the
// worker, the copy that social scrapers actually fetch for /case/* and
// /updates/*, kept saying en_US.) Describing the tags as data instead lets both
// renderers share one list: <Seo> renders them as react-helmet children, the
// worker renders them as escaped HTML.
export type HeadTag =
  | { kind: "title"; content: string }
  | { kind: "meta"; attr: "name" | "property"; key: string; content: string }
  | { kind: "link"; rel: string; href: string; type?: string; title?: string };

export interface HeadTagInput {
  title: string;
  description: string;
  canonicalUrl: string;
  /** Absolute URL. Defaults to the site social card. */
  imageUrl?: string;
  imageAlt?: string;
  /** Set only for an image whose size is known; omitted otherwise. */
  imageWidth?: number;
  imageHeight?: number;
  type?: "website" | "article" | "profile";
  /**
   * The reader's active language, for the og:locale pair. Pass i18n.language on
   * pages that translate their own copy; omit it on pages whose copy does not
   * switch, which get the Nepali-first default. See ogLocale.
   */
  language?: string;
  /** Open Graph / Twitter description, when it differs from the meta one. */
  socialDescription?: string;
  publishedTime?: string | null;
  modifiedTime?: string | null;
  tags?: string[];
  /** e.g. "noindex, nofollow" — keeps unlisted records out of search. */
  robots?: string | null;
}

// Build the ordered head tags for a page. The order matches what the pages and
// the worker emitted before this became shared, so the rendered head is
// unchanged apart from the drift this collapses.
export function buildHeadTags(input: HeadTagInput): HeadTag[] {
  const imageUrl = input.imageUrl ?? SOCIAL_IMAGE_URL;
  const social = input.socialDescription ?? input.description;
  const locales = ogLocale(input.language);

  // Dimensions describe the bytes, so they may only be emitted for an image
  // whose size we know: the site social card, or a caller that measured it.
  // Case banners and CMS images reach here at arbitrary sizes — claiming
  // 1200x630 for those would hand scrapers a wrong aspect ratio.
  const isSocialCard = imageUrl === SOCIAL_IMAGE_URL;
  const width = input.imageWidth ?? (isSocialCard ? SOCIAL_IMAGE_WIDTH : undefined);
  const height = input.imageHeight ?? (isSocialCard ? SOCIAL_IMAGE_HEIGHT : undefined);

  const tags: HeadTag[] = [
    { kind: "title", content: input.title },
    { kind: "meta", attr: "name", key: "description", content: input.description },
  ];

  if (input.robots) {
    tags.push({ kind: "meta", attr: "name", key: "robots", content: input.robots });
  }

  tags.push(
    { kind: "link", rel: "canonical", href: input.canonicalUrl },
    { kind: "meta", attr: "property", key: "og:site_name", content: SITE_NAME },
    { kind: "meta", attr: "property", key: "og:type", content: input.type ?? "website" },
    { kind: "meta", attr: "property", key: "og:url", content: input.canonicalUrl },
    { kind: "meta", attr: "property", key: "og:title", content: input.title },
    { kind: "meta", attr: "property", key: "og:description", content: social },
    { kind: "meta", attr: "property", key: "og:image", content: imageUrl },
  );

  if (input.imageAlt) {
    tags.push({ kind: "meta", attr: "property", key: "og:image:alt", content: input.imageAlt });
  }
  if (width !== undefined && height !== undefined) {
    tags.push(
      { kind: "meta", attr: "property", key: "og:image:width", content: String(width) },
      { kind: "meta", attr: "property", key: "og:image:height", content: String(height) },
    );
  }

  tags.push(
    { kind: "meta", attr: "property", key: "og:locale", content: locales.locale },
    { kind: "meta", attr: "property", key: "og:locale:alternate", content: locales.alternate },
  );

  if (input.publishedTime) {
    tags.push({
      kind: "meta",
      attr: "property",
      key: "article:published_time",
      content: input.publishedTime,
    });
  }
  if (input.modifiedTime) {
    tags.push({
      kind: "meta",
      attr: "property",
      key: "article:modified_time",
      content: input.modifiedTime,
    });
  }
  for (const tag of input.tags ?? []) {
    tags.push({ kind: "meta", attr: "property", key: "article:tag", content: tag });
  }

  // twitter:site is site-wide and lives in index.html, so it is deliberately
  // absent here — emitting it per page would duplicate it in the pre-rendered
  // head. The worker preserves the static one instead of stripping it.
  tags.push(
    { kind: "meta", attr: "name", key: "twitter:card", content: "summary_large_image" },
    { kind: "meta", attr: "name", key: "twitter:title", content: input.title },
    { kind: "meta", attr: "name", key: "twitter:description", content: social },
    { kind: "meta", attr: "name", key: "twitter:image", content: imageUrl },
  );
  if (input.imageAlt) {
    tags.push({ kind: "meta", attr: "name", key: "twitter:image:alt", content: input.imageAlt });
  }

  return tags;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Render head tags as an HTML fragment, for the Worker injecting share metadata
// into the SPA shell. Every value is escaped, which the head-stripping regexes
// in worker.ts rely on to keep `[^>]*` from overrunning an attribute.
export function renderHeadTagsToHtml(tags: HeadTag[]): string {
  return tags
    .map((tag) => {
      if (tag.kind === "title") {
        return `<title>${escapeHtml(tag.content)}</title>`;
      }
      if (tag.kind === "meta") {
        return `<meta ${tag.attr}="${escapeHtml(tag.key)}" content="${escapeHtml(tag.content)}" />`;
      }
      const type = tag.type ? ` type="${escapeHtml(tag.type)}"` : "";
      const title = tag.title ? ` title="${escapeHtml(tag.title)}"` : "";
      return `<link rel="${escapeHtml(tag.rel)}"${type} href="${escapeHtml(tag.href)}"${title} />`;
    })
    .join("\n");
}
