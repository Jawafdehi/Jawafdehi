import { Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";

import { Seo } from "@/components/Seo";
import { PageHero } from "@/components/ui/page-hero";
import { engineeringBody, hasEngineeringBody, type EngineeringLang } from "@/content/engineering/bodies";
import {
  ENGINEERING_PAGES,
  engineeringHref,
  getEngineeringPage,
  pickLocale,
} from "@/content/engineering/pages";
import { cn } from "@/lib/utils";
import { pageCard } from "@/utils/page-cards";
import { SITE_URL } from "@/utils/seo";

const sideLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "block rounded-xl px-3 py-2 text-[15px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    isActive ? "bg-muted text-primary" : "text-primary/70 hover:bg-muted/60 hover:text-primary",
  );

/**
 * The article's pre-rendered HTML, if the page was loaded from the pre-render
 * and the client has not replaced it yet. Read during the first client render,
 * before React commits over the server DOM (as LegalPage does).
 */
function readPrerenderedBody(slug: string, lang: EngineeringLang): string | null {
  if (typeof document === "undefined") return null;
  const el = document.querySelector<HTMLElement>(`[data-engineering-body="${slug}"]`);
  return el && el.lang === lang && el.innerHTML.trim() ? el.innerHTML : null;
}

/** One page of the Engineering section; its content comes from the registry. */
const EngineeringPage = ({ slug }: Readonly<{ slug: string }>) => {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const page = getEngineeringPage(slug);
  const href = engineeringHref(page);
  // The Nepali article if there is one, else the English.
  const lang: EngineeringLang = language?.startsWith("ne") && hasEngineeringBody(slug, "ne") ? "ne" : "en";
  const Body = engineeringBody(slug, lang);
  const [prerendered] = useState(() => readPrerenderedBody(slug, lang));

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Seo
        title={`${page.title.en} — Jawafdehi`}
        description={page.description.en}
        canonicalUrl={`${SITE_URL}${href}`}
        {...(page.card && pageCard(page.card))}
      />

      <main id="main-content" className="flex-1">
        <PageHero
          id={`engineering-${page.slug}`}
          eyebrow={t("nav.engineering", "Engineering")}
          title={pickLocale(page.title, language)}
          description={pickLocale(page.description, language)}
        />

        <div className="layout-container grid gap-10 pb-20 md:pb-28 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-14">
          {/* The section's pages. Fed by the registry, so a page added there
              shows up here (and in the footer) with no change to this file. */}
          <nav aria-label={t("nav.engineering", "Engineering")} className="min-w-0 lg:sticky lg:top-24 lg:self-start">
            <p className="px-3 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
              {t("nav.engineering", "Engineering")}
            </p>
            <ul className="mt-2 flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
              {ENGINEERING_PAGES.map((item) => (
                <li key={item.slug} className="shrink-0">
                  <NavLink to={engineeringHref(item)} end className={sideLinkClass}>
                    {pickLocale(item.navLabel, language)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          {/* min-w-0 on both grid items: without it a 32rem table (or the
              sidebar's scrolling list) sets the column's minimum width and
              pushes the page wider than a phone, instead of scrolling in place. */}
          <article className="min-w-0 max-w-3xl" data-engineering-body={page.slug} lang={lang}>
            <Suspense
              fallback={
                prerendered ? <div className="contents" dangerouslySetInnerHTML={{ __html: prerendered }} /> : null
              }
            >
              <Body />
            </Suspense>
          </article>
        </div>
      </main>
    </div>
  );
};

export default EngineeringPage;
