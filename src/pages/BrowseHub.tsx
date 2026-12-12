import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";

import { CaseCard } from "@/components/CaseCard";
import { NepalDistrictMap } from "@/components/browse/NepalDistrictMap";
import { Seo } from "@/components/Seo";
import { CaseDisclaimerBanner } from "@/components/case-detail/case-disclaimer-banner";
import { EmptyState } from "@/components/ui/empty-state";
import { PageBreadcrumb } from "@/components/ui/page-breadcrumb";
import { PaginationControls } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import "@/i18n/lazy/browse";
import {
  HUB_MIN_CASES,
  HUB_PAGE_SIZE,
  facetLabel,
  hubIntroFacts,
  hubLabel,
  hubPath,
  listedHubs,
  parseBrowsePath,
  type Hub,
  type HubKind,
} from "@/lib/browse-hubs";
import { caseCardPropsFromSearchResult } from "@/lib/case-card-props";
import { hubIndexQuery, hubListQuery, hubSummaryQuery } from "@/queries/browse";
import { formatDateForLanguage } from "@/utils/date";
import { formatCount } from "@/utils/number";
import { SITE_NAME, SITE_URL, truncateMeta } from "@/utils/seo";

const chip = "rounded-full bg-muted px-3 py-1 text-[13px] text-primary";
const link = "text-primary underline decoration-primary/30 underline-offset-4 hover:decoration-primary";

/**
 * /browse/ and /browse/<office|charge|district>/<id>/: published cases grouped
 * by office kind, charge or district (lib/browse-hubs.ts). Rendered at the edge
 * with every case on the page as a plain link and ?page= links to the rest, so
 * a crawler reaches every case in the group. The intro is built from the
 * search API's numbers only.
 */
const BrowseHub = () => {
  const { pathname, search } = useLocation();
  const parsed = parseBrowsePath(pathname, search);
  if (parsed === "index") return <BrowseIndex />;
  if (parsed === null) return <HubMissing />;
  return <HubPage hub={parsed} />;
};

function HubMissing({ failed = false }: Readonly<{ failed?: boolean }>) {
  const { t } = useTranslation();
  return (
    <div className="layout-container flex-1">
      <Seo
        title={`${t(failed ? "browse.failed.title" : "browse.notFound.title")} | ${SITE_NAME}`}
        description={t(failed ? "browse.failed.line" : "browse.notFound.line")}
        canonicalUrl={`${SITE_URL}/browse/`}
        robots="noindex"
      />
      <EmptyState
        actions={
          <Link className={link} to="/browse/">
            {t("browse.allHubs")}
          </Link>
        }
        description={t(failed ? "browse.failed.line" : "browse.notFound.line")}
        fullHeight
        headingLevel="h1"
        kind={failed ? "couldNotLoad" : "notFound"}
        title={t(failed ? "browse.failed.title" : "browse.notFound.title")}
      />
    </div>
  );
}

function HubPage({ hub }: Readonly<{ hub: Hub }>) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const summary = useQuery({ ...hubSummaryQuery(hub), retry: false, staleTime: 5 * 60 * 1000 });
  const list = useQuery({ ...hubListQuery(hub), retry: false, staleTime: 5 * 60 * 1000 });

  if (summary.isLoading || list.isLoading) {
    return (
      <div aria-busy="true" className="layout-container pb-20 pt-8 md:pt-10">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="mt-6 h-11 w-2/3 rounded-xl" />
        <Skeleton className="mt-4 h-24 w-full max-w-3xl rounded-xl" />
      </div>
    );
  }
  if (summary.isError || list.isError || !summary.data || !list.data) {
    const notFound = [summary.error, list.error].some(
      (e) => (e as { response?: { status?: number } } | null)?.response?.status === 404,
    );
    return <HubMissing failed={!notFound} />;
  }

  const label = hubLabel(hub, language);
  const n = formatCount(summary.data.newest.count, undefined, language);
  const title = t(`browse.title.${hub.kind}`, { label });
  const pageTitle = hub.page > 1 ? t("browse.pageTitle", { title, page: formatCount(hub.page, undefined, language) }) : title;
  const facts = hubIntroFacts(hub, summary.data.newest, summary.data.oldest);
  const bs = (iso: string) => formatDateForLanguage(iso, "PP", null, language).primary;
  const sentences = [
    t(`browse.count.${hub.kind}`, { label, n }),
    facts.first && facts.last ? t("browse.dateRange", { from: bs(facts.first), to: bs(facts.last) }) : "",
  ].filter(Boolean);
  const canonicalUrl = `${SITE_URL}${hubPath(hub)}`;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Seo
        title={`${pageTitle} | ${SITE_NAME}`}
        description={truncateMeta(sentences.join(" "))}
        canonicalUrl={canonicalUrl}
        language={language}
      />
      <div className="layout-container flex-1 pb-20 pt-8 md:pt-10">
        <div className="max-w-4xl">
          <PageBreadcrumb
            items={[
              { label: t("nav.home"), to: "/" },
              { label: t("browse.kicker"), to: "/browse/" },
              { label },
            ]}
          />
          <h1 className="font-home-display mt-6 text-balance text-[2rem] text-primary sm:text-[2.5rem]">{pageTitle}</h1>
          <div className="mt-4 space-y-3 text-[17px] leading-8 text-muted-foreground">
            <p>{sentences.join(" ")}</p>
            {facts.topDistricts.length ? (
              <FactRow heading={t("browse.topDistricts")}>
                {facts.topDistricts.map((f) => (
                  <HubChip key={f.name} kind="district" name={f.name} count={f.count} />
                ))}
              </FactRow>
            ) : null}
            {facts.topCharges.length ? (
              <FactRow heading={t("browse.topCharges")}>
                {facts.topCharges.map((f) => (
                  <HubChip key={f.name} kind="charge" name={f.name} count={f.count} />
                ))}
              </FactRow>
            ) : null}
            {hub.kind === "office" ? <p className="text-[15px]">{t("browse.officeRule", { label })}</p> : null}
          </div>
          <div className="mt-6">
            <CaseDisclaimerBanner>{t("footer.disclaimer")}</CaseDisclaimerBanner>
          </div>
        </div>

        <section aria-labelledby="hub-list">
          <h2 id="hub-list" className="text-xl text-primary">
            {t("browse.listHeading")}
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.data.results.map((result) => (
              <CaseCard key={result.id} viewMode="grid" {...caseCardPropsFromSearchResult(result, language)} />
            ))}
          </div>
          <PaginationControls
            className="mt-8"
            hrefFor={(page) => hubPath({ ...hub, page })}
            onPageChange={() => {}}
            page={hub.page}
            pageSize={HUB_PAGE_SIZE}
            totalItems={list.data.count}
          />
        </section>
        <p className="mt-10">
          <Link className={link} to="/browse/">
            {t("browse.allHubs")}
          </Link>
        </p>
      </div>
    </div>
  );
}

function FactRow({ heading, children }: Readonly<{ heading: string; children: React.ReactNode }>) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[15px]">
      <span>{heading}</span>
      {children}
    </div>
  );
}

function HubChip({ kind, name, count }: Readonly<{ kind: "district" | "charge"; name: string; count: number }>) {
  const { i18n } = useTranslation();
  const text = `${facetLabel(kind, name, i18n.language)} · ${formatCount(count, undefined, i18n.language)}`;
  const path = hubPath({ kind, id: kind === "district" ? name.toLowerCase() : name, page: 1 });
  // Link only to a hub that exists: a known id, and HUB_MIN_CASES here means at
  // least that many there (the other hub holds every case with this value).
  const live = count >= HUB_MIN_CASES && parseBrowsePath(path, "") !== null;
  return live ? (
    <Link className={`${chip} hover:bg-primary/[0.08]`} to={path}>
      {text}
    </Link>
  ) : (
    <span className={chip}>{text}</span>
  );
}

function BrowseIndex() {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { data, isLoading, isError } = useQuery({ ...hubIndexQuery(), retry: false, staleTime: 5 * 60 * 1000 });
  if (isLoading) {
    return (
      <div aria-busy="true" className="layout-container pb-20 pt-8 md:pt-10">
        <Skeleton className="h-11 w-2/3 rounded-xl" />
      </div>
    );
  }
  if (isError || !data) return <HubMissing failed />;
  const hubs = listedHubs(data.facets, data.officeCounts);
  const groups: HubKind[] = ["office", "charge", "district"];

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Seo
        title={`${t("browse.index.title")} | ${SITE_NAME}`}
        description={t("browse.index.description")}
        canonicalUrl={`${SITE_URL}/browse/`}
        language={language}
      />
      <div className="layout-container flex-1 pb-20 pt-8 md:pt-10">
        <PageBreadcrumb items={[{ label: t("nav.home"), to: "/" }, { label: t("browse.kicker") }]} />
        <h1 className="font-home-display mt-6 text-[2rem] text-primary sm:text-[2.5rem]">{t("browse.index.title")}</h1>
        <p className="mt-4 max-w-3xl text-[17px] leading-8 text-muted-foreground">{t("browse.index.description")}</p>
        {groups.map((kind) => {
          const rows = hubs.filter((h) => h.kind === kind);
          if (!rows.length) return null;
          return (
            <section key={kind} aria-labelledby={`browse-${kind}`} className="mt-10">
              <h2 id={`browse-${kind}`} className="text-xl text-primary">
                {t(`browse.index.${kind}`)}
              </h2>
              {kind === "district" ? <NepalDistrictMap facets={data.facets?.district ?? []} /> : null}
              <ul className="mt-4 flex flex-wrap gap-2">
                {rows.map((h) => (
                  <li key={h.id}>
                    <Link className={`${chip} inline-flex min-h-9 items-center hover:bg-primary/[0.08]`} to={hubPath({ ...h, page: 1 })}>
                      {hubLabel(h, language)} · {t("browse.index.count", { n: formatCount(h.count, undefined, language) })}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export default BrowseHub;
