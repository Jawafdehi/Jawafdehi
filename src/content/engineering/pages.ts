// The Engineering section: every page under /engineering/, in the order the
// section's sidebar and the footer's Engineering column list them.
//
// To add a page (e.g. "AI Engineering"):
//   1. Write its article as markdown in this folder, named for its slug:
//      ai-engineering.md, and optionally ai-engineering.ne.md in Nepali
//      (GitHub-flavoured: headings from ##, tables, lists, links). Without a
//      Nepali file the English one is shown. ./bodies.tsx finds them by name.
//   2. Add an entry below with its slug, path, titles and description.
//   3. Register the path in src/routes.tsx
//        "/engineering/ai-engineering": <EngineeringPage slug="ai-engineering" />,
//      and in src/data/site-routes.ts (copy the /engineering row).
// src/content/engineering/pages.test.ts fails if step 3 is missed.
// Optional: a share card (step 4) — add it to src/data/page-cards.json, draw it
// with scripts/render-social-card.mjs, and name it in "card" below.
import type { PageCardSlug } from "@/utils/page-cards";

type Localized = { en: string; ne: string };

export type EngineeringPage = {
  slug: string;
  /** Canonical path, without the trailing slash (as in SITE_ROUTES). */
  path: string;
  /** Full page title, shown as the page heading. */
  title: Localized;
  /** Short name for the sidebar and the footer. */
  navLabel: Localized;
  /** One line under the heading, also the meta description. */
  description: Localized;
  /** Its share card in src/data/page-cards.json; without one, the site default. */
  card?: PageCardSlug;
};

export const ENGINEERING_PAGES: readonly EngineeringPage[] = [
  {
    slug: "overview",
    path: "/engineering",
    card: "engineering",
    title: { en: "Engineering @ Jawafdehi", ne: "जवाफदेहीमा इन्जिनियरिङ" },
    navLabel: { en: "Overview", ne: "परिचय" },
    description: {
      en: "How we build Nepal's permanent corruption case archive: the stack, how we work, the hard problems and how to get involved.",
      ne: "नेपालको भ्रष्टाचार मुद्दाको स्थायी अभिलेख हामी कसरी बनाउँछौँ: प्रविधि, काम गर्ने तरिका, कठिन समस्या र सहभागी हुने उपाय।",
    },
  },
  {
    slug: "ai-safety",
    path: "/engineering/ai-safety",
    title: { en: "AI Safety", ne: "एआई सुरक्षा" },
    navLabel: { en: "AI Safety", ne: "एआई सुरक्षा" },
    description: {
      en: "How we keep Jawafdehi Chat accurate and safe when it talks about real people's cases: what is in place today, and what we are building next.",
      ne: "वास्तविक व्यक्तिका मुद्दाबारे बोल्दा जवाफदेही च्याटलाई कसरी सही र सुरक्षित राख्छौँ: अहिले के छ, र अब के बनाउँदैछौँ।",
    },
  },
];

export function getEngineeringPage(slug: string): EngineeringPage {
  const page = ENGINEERING_PAGES.find((p) => p.slug === slug);
  if (!page) throw new Error(`no engineering page "${slug}"`);
  return page;
}

/** The path as the site links it: slash-terminated, the canonical form. */
export const engineeringHref = (page: EngineeringPage) => `${page.path}/`;

export const pickLocale = <T,>(value: { en: T; ne?: T }, language: string | undefined): T =>
  (language?.startsWith("ne") ? value.ne : undefined) ?? value.en;
