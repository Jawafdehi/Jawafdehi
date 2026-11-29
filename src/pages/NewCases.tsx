import { useState } from "react";
import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { Seo } from "@/components/Seo";
import { Mail, Rss } from "@/components/icons";
import { NewCaseRow } from "@/components/new-cases/new-case-row";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LightHero } from "@/components/ui/light-hero";
import { Skeleton } from "@/components/ui/skeleton";
import {
  casesInWeek,
  cutoffFor,
  feedUrls,
  formatCount,
  formatWeekAD,
  formatWeekBS,
  nepalToday,
  planWeeks,
  recentWeeks,
  uniqueById,
  weeksAgo,
  weeksToFetch,
  WEEKS_PER_STEP,
  type WeekRange,
  type WeekSlice,
} from "@/lib/new-cases";
import { newCasesWeekPagesQuery, newCasesWeekQuery, olderCasesQuery } from "@/queries/new-cases";
import type { Case } from "@/types/jds";
import { SITE_NAME, SITE_URL } from "@/utils/seo";

const pillLink =
  "inline-flex h-10 items-center gap-2 rounded-full bg-muted px-4 text-[15px] text-primary transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 [&_svg]:h-4 [&_svg]:w-4";

/**
 * /new-cases: every case published in the last few weeks, grouped by the
 * Friday → Thursday week of the weekly digest, newest first, with the RSS and
 * Atom feeds and the newsletter for anyone who wants them delivered.
 */
const NewCases = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "ne" ? "ne" : "en";
  const [weeks, setWeeks] = useState(WEEKS_PER_STEP);

  // Pre-rendered at build time, but the list itself is fetched in the browser,
  // so "today" is the reader's today, not the build's.
  const today = nepalToday();
  // One spare week, in case the current week is empty and hidden.
  const fetched = recentWeeks(today, weeksToFetch(weeks));
  // Every week asks for its own count and first rows at once, and draws as soon
  // as its answer lands: no week waits for another, nor for the whole window.
  // "Show older weeks" adds weeks; the ones already loaded come from the cache.
  const weekQueries = useQueries({ queries: fetched.map((week) => newCasesWeekQuery(week)) });
  const older = useQuery(olderCasesQuery(cutoffFor(today, weeksToFetch(weeks))));

  const current = weekQueries[0];
  const plan = current.data ? planWeeks(fetched, current.data.count, weeks) : null;
  const spareCount = plan?.spare ? weekQueries[fetched.indexOf(plan.spare)]?.data?.count : undefined;
  // A failed probe offers the button rather than hiding it: the next load finds out.
  const hasOlder = (spareCount ?? 0) > 0 || older.data === true || older.isError;
  const isFetching = weekQueries.some((query) => query.isFetching) || older.isFetching;
  const feeds = feedUrls(lang);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Seo
        title={`${t("newCases.meta.title")} | ${SITE_NAME}`}
        description={t("newCases.meta.description")}
        canonicalUrl={`${SITE_URL}/new-cases/`}
        language={i18n.language}
      >
        <link rel="alternate" type="application/rss+xml" title={t("newCases.feeds.rssTitle")} href={feeds.rss} />
        <link rel="alternate" type="application/atom+xml" title={t("newCases.feeds.atomTitle")} href={feeds.atom} />
      </Seo>

      <main id="main-content" className="flex-1">
        <LightHero
          id="new-cases-title"
          eyebrow={t("newCases.eyebrow")}
          title={t("newCases.title")}
          description={t("newCases.description")}
          tight
        >
          <div className="mt-8">
            <p id="new-cases-subscribe" className="text-sm text-muted-foreground">
              {t("newCases.subscribe.label")}
            </p>
            <ul aria-labelledby="new-cases-subscribe" className="mt-3 flex flex-wrap items-center gap-2">
              <li>
                <a href="#footer-newsletter-title" className={pillLink}>
                  <Mail aria-hidden="true" />
                  {t("newCases.subscribe.email")}
                </a>
              </li>
              <li>
                <a href={feeds.rss} className={pillLink} type="application/rss+xml">
                  <Rss aria-hidden="true" />
                  {t("newCases.subscribe.rss")}
                </a>
              </li>
              <li>
                <a href={feeds.atom} className={pillLink} type="application/atom+xml">
                  <Rss aria-hidden="true" />
                  {t("newCases.subscribe.atom")}
                </a>
              </li>
            </ul>
          </div>
        </LightHero>

        <section aria-labelledby="new-cases-title" className="pb-20 md:pb-28">
          <div className="layout-container">
            <div className="max-w-4xl">
              {current.isError && !current.data ? (
                <EmptyState kind="couldNotLoad" title={t("newCases.errorTitle")} description={t("newCases.error")} />
              ) : !plan ? (
                <NewCasesSkeleton />
              ) : (
                <>
                  <div className="space-y-12">
                    {plan.shown.map((week) => {
                      const query = weekQueries[fetched.indexOf(week)];
                      return query?.data ? (
                        <WeekSection key={week.start} week={week} slice={query.data} ago={weeksAgo(week.start, today)} lang={lang} />
                      ) : query?.isError ? (
                        <WeekError key={week.start} week={week} ago={weeksAgo(week.start, today)} lang={lang} />
                      ) : (
                        <WeekSkeleton key={week.start} />
                      );
                    })}
                  </div>
                  {hasOlder ? (
                    <div className="mt-12 flex justify-center print:hidden">
                      <Button
                        variant="quiet"
                        onClick={() => setWeeks((current) => current + WEEKS_PER_STEP)}
                        disabled={isFetching}
                        aria-busy={isFetching}
                      >
                        {isFetching ? t("newCases.loadingOlder") : t("newCases.showOlder")}
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};

function WeekHeader({
  week,
  ago,
  lang,
  count,
}: Readonly<{ week: WeekRange; ago: number; lang: "ne" | "en"; count?: number }>) {
  const { t } = useTranslation();
  const bs = formatWeekBS(week);
  const ad = formatWeekAD(week);
  const relative = ago === 0 ? t("newCases.week.thisWeek") : ago === 1 ? t("newCases.week.lastWeek") : null;
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-border pb-3">
      <div className="min-w-0">
        {relative ? <p className="text-sm text-muted-foreground">{relative}</p> : null}
        <h2 id={`week-${week.start}`} className="font-case-section-title text-2xl text-primary">
          {lang === "ne" ? bs : ad}
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{lang === "ne" ? ad : bs}</p>
      </div>
      {count === undefined ? null : (
        <p className="rounded-full bg-muted px-3 py-1 text-sm text-primary">
          {t("newCases.week.count", { count, formatted: formatCount(count, lang) })}
        </p>
      )}
    </header>
  );
}

function WeekSection({
  week,
  slice,
  ago,
  lang,
}: Readonly<{ week: WeekRange; slice: WeekSlice<Case>; ago: number; lang: "ne" | "en" }>) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  // The whole week is fetched only once a reader asks for it, a page at a time.
  const all = useInfiniteQuery({ ...newCasesWeekPagesQuery(week), enabled: expanded });
  const { count } = slice;
  const loaded = all.data ? uniqueById(casesInWeek(all.data.pages.flatMap((page) => page.results ?? []), week)) : null;
  const rows = expanded && loaded && loaded.length >= slice.cases.length ? loaded : slice.cases;
  const remaining = Math.max(0, count - rows.length);

  return (
    <section aria-labelledby={`week-${week.start}`}>
      <WeekHeader week={week} ago={ago} lang={lang} count={count} />

      {count === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">{t("newCases.week.none")}</p>
      ) : (
        <>
          <ol>
            {rows.map((item) => (
              <NewCaseRow key={item.id} item={item} />
            ))}
          </ol>
          {remaining > 0 ? (
            <div className="pt-2 print:hidden">
              {!expanded ? (
                <Button variant="quiet" size="sm" onClick={() => setExpanded(true)}>
                  {t("newCases.week.showAll", { count, formatted: formatCount(count, lang) })}
                </Button>
              ) : all.isFetching ? (
                <Button variant="quiet" size="sm" disabled aria-busy>
                  {t("newCases.loadingOlder")}
                </Button>
              ) : all.isError ? (
                <p className="text-sm text-muted-foreground">{t("newCases.error")}</p>
              ) : all.hasNextPage ? (
                <Button variant="quiet" size="sm" onClick={() => void all.fetchNextPage()}>
                  {t("newCases.week.showMore", { formatted: formatCount(remaining, lang) })}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function WeekError({ week, ago, lang }: Readonly<{ week: WeekRange; ago: number; lang: "ne" | "en" }>) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby={`week-${week.start}`}>
      <WeekHeader week={week} ago={ago} lang={lang} />
      <p className="py-4 text-sm text-muted-foreground">{t("newCases.error")}</p>
    </section>
  );
}

function WeekSkeleton() {
  return (
    <div aria-hidden="true" data-skeleton="">
      <Skeleton className="h-7 w-56" />
      <Skeleton className="mt-2 h-4 w-36" />
      <div className="mt-4 space-y-5">
        {Array.from({ length: 3 }, (_, row) => (
          <div key={row} className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-4 sm:grid-cols-[5.5rem_minmax(0,1fr)]">
            <Skeleton className="h-4 w-14" />
            <div className="space-y-2">
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-4 w-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function NewCasesSkeleton() {
  const { t } = useTranslation();
  return (
    <output aria-label={t("newCases.loading")} className="block space-y-10">
      {Array.from({ length: 2 }, (_, week) => (
        <div key={week} aria-hidden="true" data-skeleton="">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="mt-2 h-4 w-36" />
          <div className="mt-4 space-y-5">
            {Array.from({ length: 4 }, (_, row) => (
              <div
                key={row}
                className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-4 sm:grid-cols-[5.5rem_minmax(0,1fr)]"
              >
                <Skeleton className="h-4 w-14" />
                <div className="space-y-2">
                  <Skeleton className="h-5 w-4/5" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-6 w-40 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </output>
  );
}

export default NewCases;
