import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import { InlineShareButtons } from "@/components/InlineShareButtons";
import { Seo } from "@/components/Seo";
import { NepalDistrictMap } from "@/components/browse/NepalDistrictMap";
import { X } from "@/components/icons";
import { PageBreadcrumb } from "@/components/ui/page-breadcrumb";
import { Skeleton } from "@/components/ui/skeleton";
import { useMounted } from "@/hooks/useMounted";
import {
  DISTRICTS,
  HUB_MIN_CASES,
  districtName,
  districtSlug,
  facetLabel,
  hubIntroFacts,
  hubPath,
  type FacetCount,
} from "@/lib/browse-hubs";
import { hubIndexQuery, hubSummaryQuery } from "@/queries/browse";
import { formatDateForLanguage } from "@/utils/date";
import { formatCount } from "@/utils/number";
import { pageCard } from "@/utils/page-cards";
import { SITE_NAME, SITE_URL } from "@/utils/seo";

const chip = "rounded-full bg-muted px-3 py-1 text-[13px] text-primary";
const link = "text-primary underline decoration-primary/30 underline-offset-4 hover:decoration-primary";
const PATH = hubPath("district-map");

/**
 * /browse/district/: the district map as a page of its own, made to be shared.
 *
 * Clicking a district opens its panel and writes ?d=<district> into the URL, so
 * a shared link opens on that district. The edge renders the page without the
 * panel (?d= is not part of what it caches), and the panel opens once the page
 * has hydrated. Every district's link on the map still points at its case list,
 * for crawlers and for a new-tab click; the chip list below repeats them as text.
 */
export function DistrictMapPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const mounted = useMounted();
  const [params, setParams] = useSearchParams();
  const { data, isLoading, isError } = useQuery({ ...hubIndexQuery(), retry: false, staleTime: 5 * 60 * 1000 });

  const facets = useMemo(
    () => [...(data?.facets?.district ?? [])].filter((f) => DISTRICTS[f.name]).sort((a, b) => b.count - a.count),
    [data],
  );
  const slug = mounted ? params.get("d") : null;
  const selected = slug ? (districtName(slug) ?? null) : null;
  const select = (name: string | null) =>
    // keepScroll: ScrollToTop would otherwise jump to the top on every pick.
    setParams(name ? { d: districtSlug(name) } : {}, { replace: true, state: { keepScroll: true } });

  const title = t("browse.mapPage.title");
  const description = t("browse.mapPage.description");
  const shareUrl = `${SITE_URL}${PATH}${selected ? `?d=${districtSlug(selected)}` : ""}`;
  const selectedCount = selected ? (facets.find((f) => f.name === selected)?.count ?? 0) : 0;
  const shareTitle = selected
    ? t("browse.mapPage.shareDistrict", {
        label: facetLabel("district", selected, language),
        n: formatCount(selectedCount, undefined, language),
      })
    : title;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Seo
        title={`${title} | ${SITE_NAME}`}
        description={description}
        canonicalUrl={`${SITE_URL}${PATH}`}
        language={language}
        {...pageCard("district-map")}
      />
      <div className="layout-container flex-1 pb-20 pt-8 md:pt-10">
        <PageBreadcrumb
          items={[
            { label: t("nav.home"), to: "/" },
            { label: t("browse.kicker"), to: "/browse/" },
            { label: t("browse.index.district") },
          ]}
        />
        <h1 className="font-home-display mt-6 text-balance text-[2rem] text-primary sm:text-[2.5rem]">{title}</h1>
        {data ? (
          <p className="mt-4 max-w-3xl text-[17px] leading-8 text-muted-foreground">
            {t("browse.mapPage.intro", {
              cases: formatCount(data.total ?? 0, undefined, language),
              districts: formatCount(facets.filter((f) => f.count > 0).length, undefined, language),
            })}
          </p>
        ) : null}

        {isLoading ? (
          <Skeleton className="mt-8 aspect-[1000/579] w-full rounded-xl" />
        ) : isError || !data ? (
          <p className="mt-8 text-muted-foreground">{t("browse.failed.line")}</p>
        ) : (
          <>
            <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
              <NepalDistrictMap facets={facets} selected={selected} onSelect={select} />
              <aside aria-live="polite" className="lg:pt-4">
                {selected ? (
                  <DistrictPanel name={selected} facets={facets} onClose={() => select(null)} />
                ) : (
                  <TopDistricts facets={facets} onSelect={select} />
                )}
              </aside>
            </div>

            <div className="mt-8 border-t border-border pt-6">
              <p className="mb-3 text-[13px] font-medium text-foreground">
                {selected
                  ? t("browse.mapPage.shareThis", { label: facetLabel("district", selected, language) })
                  : t("browse.mapPage.share")}
              </p>
              <InlineShareButtons url={shareUrl} title={shareTitle} description={description} />
            </div>

            <section aria-labelledby="all-districts" className="mt-12">
              <h2 id="all-districts" className="text-xl text-primary">
                {t("browse.mapPage.allDistricts")}
              </h2>
              <ul className="mt-4 flex flex-wrap gap-2">
                {facets
                  .filter((f) => f.count >= HUB_MIN_CASES)
                  .map((f) => (
                    <li key={f.name}>
                      <Link
                        className={`${chip} inline-flex min-h-9 items-center hover:bg-primary/[0.08]`}
                        to={hubPath({ kind: "district", id: districtSlug(f.name), page: 1 })}
                      >
                        {facetLabel("district", f.name, language)} ·{" "}
                        {t("browse.index.count", { n: formatCount(f.count, undefined, language) })}
                      </Link>
                    </li>
                  ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

/** The panel before any district is picked: the five with the most cases. */
function TopDistricts({
  facets,
  onSelect,
}: Readonly<{ facets: readonly FacetCount[]; onSelect: (name: string) => void }>) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  return (
    <div className="rounded-xl border border-border p-5">
      <p className="text-[15px] leading-6 text-muted-foreground">{t("browse.mapPage.pick")}</p>
      <h2 className="mt-5 text-[13px] font-medium uppercase tracking-wide text-muted-foreground">
        {t("browse.mapPage.mostCases")}
      </h2>
      <ol className="mt-2 divide-y divide-border">
        {facets.slice(0, 5).map((f) => (
          <li key={f.name}>
            <button
              type="button"
              onClick={() => onSelect(f.name)}
              className="flex w-full items-baseline justify-between gap-3 py-2.5 text-left text-[15px] text-primary hover:underline"
            >
              <span>{facetLabel("district", f.name, language)}</span>
              <span className="tabular-nums text-muted-foreground">{formatCount(f.count, undefined, language)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** One district's numbers: its count and rank, and (for a district with a
 * list) its most frequent charges, court-date range and a link to the list. */
function DistrictPanel({
  name,
  facets,
  onClose,
}: Readonly<{ name: string; facets: readonly FacetCount[]; onClose: () => void }>) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const count = facets.find((f) => f.name === name)?.count ?? 0;
  const hub = { kind: "district" as const, id: districtSlug(name), page: 1 };
  const hasList = count >= HUB_MIN_CASES;
  const summary = useQuery({ ...hubSummaryQuery(hub), enabled: hasList, retry: false, staleTime: 5 * 60 * 1000 });
  const facts = summary.data ? hubIntroFacts(hub, summary.data.newest, summary.data.oldest) : null;
  // Rank among districts with cases; ties share the better rank.
  const rank = count > 0 ? facets.filter((f) => f.count > count).length + 1 : null;
  const withCases = facets.filter((f) => f.count > 0).length;
  const bs = (iso: string) => formatDateForLanguage(iso, "PP", null, language).primary;
  const label = facetLabel("district", name, language);

  return (
    <div className="rounded-xl border border-border p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-home-display text-[1.75rem] leading-tight text-primary">{label}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("browse.mapPage.close")}
          className="-mr-1 -mt-1 rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      <p className="mt-3 text-[2.5rem] font-medium leading-none tabular-nums text-foreground">
        {formatCount(count, undefined, language)}
      </p>
      <p className="mt-1 text-[14px] text-muted-foreground">{t("browse.mapPage.casesLinked")}</p>
      {rank ? (
        <p className="mt-3 text-[14px] text-muted-foreground">
          {t("browse.mapPage.rank", {
            rank: formatCount(rank, undefined, language),
            of: formatCount(withCases, undefined, language),
          })}
        </p>
      ) : null}

      {hasList ? (
        <>
          {summary.isLoading ? <Skeleton className="mt-5 h-16 w-full rounded-lg" /> : null}
          {facts?.topCharges.length ? (
            <div className="mt-5">
              <h3 className="text-[13px] font-medium uppercase tracking-wide text-muted-foreground">
                {t("browse.topCharges")}
              </h3>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {facts.topCharges.map((f) => (
                  <li key={f.name}>
                    <Link
                      className={`${chip} inline-block hover:bg-primary/[0.08]`}
                      to={hubPath({ kind: "charge", id: f.name, page: 1 })}
                    >
                      {facetLabel("charge", f.name, language)} · {formatCount(f.count, undefined, language)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {facts?.first && facts.last ? (
            <p className="mt-4 text-[14px] leading-6 text-muted-foreground">
              {t("browse.dateRange", { from: bs(facts.first), to: bs(facts.last) })}
            </p>
          ) : null}
          <Link
            to={hubPath(hub)}
            className="mt-5 inline-flex min-h-10 items-center rounded-full bg-primary px-4 text-[14px] font-medium text-primary-foreground hover:bg-primary/90"
          >
            {t("browse.mapPage.seeCases", { n: formatCount(count, undefined, language) })} →
          </Link>
        </>
      ) : (
        <p className="mt-5 text-[14px] leading-6 text-muted-foreground">{t("browse.mapPage.noList")}</p>
      )}
      <p className="mt-5 text-[13px]">
        <Link className={link} to={`/search/?type=case&district=${encodeURIComponent(name)}`}>
          {t("browse.mapPage.search")}
        </Link>
      </p>
    </div>
  );
}
