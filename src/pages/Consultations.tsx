import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { Seo } from "@/components/Seo";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { daysLeft } from "@/lib/consultations/section-tree";
import { consultationsApi } from "@/services/consultations-api";
import { formatBSString } from "@/utils/bs-calendar";
import { SITE_URL } from "@/utils/seo";
import { toNepaliDigits } from "@/utils/name-summary";
import "@/i18n/lazy/consultations";

/** /consultations — drafts open (or recently open) for public comment. */
export default function Consultations() {
  const { t, i18n } = useTranslation();
  const isNe = i18n.language !== "en";
  const { data, isLoading, error } = useQuery({
    queryKey: ["consultations"],
    queryFn: () => consultationsApi.list(),
  });

  return (
    <main className="bg-background py-8 md:py-12">
      <Seo
        title={`${t("consultations.listTitle")} — Jawafdehi`}
        description={t("consultations.listIntro")}
        canonicalUrl={`${SITE_URL}/consultations/`}
        language={i18n.language}
      />
      <div className="layout-container max-w-4xl space-y-6">
        <header className="space-y-3">
          <h1 className="text-2xl font-semibold md:text-3xl">{t("consultations.listTitle")}</h1>
          <p className="text-[15px] leading-7 text-muted-foreground">{t("consultations.listIntro")}</p>
        </header>

        {isLoading && <Skeleton className="h-28 w-full" />}
        {error && <EmptyState kind="couldNotLoad" title={t("consultations.loadFailed")} />}
        {data && data.length === 0 && <EmptyState kind="nothingYet" title={t("consultations.empty")} />}

        <ul className="space-y-3">
          {data?.map((c) => {
            const left = daysLeft(c.deadline);
            const n = isNe ? toNepaliDigits(Math.max(left, 0)) : String(Math.max(left, 0));
            return (
              <li key={c.slug}>
                <Link
                  to={`/consultations/${c.slug}/`}
                  className="block rounded-xl border border-border p-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <p className="text-sm text-muted-foreground">{(!isNe && c.issuer_en) || c.issuer_ne}</p>
                  <h2 className="mt-1 text-lg font-semibold">{(!isNe && c.title_en) || c.title_ne}</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {t("consultations.deadline")}: {(isNe && formatBSString(c.deadline_bs)) || c.deadline}
                    {c.status === "open" && left > 0 && ` · ${t("consultations.daysLeft", { count: left, n })}`}
                    {c.status === "open" && left === 0 && ` · ${t("consultations.lastDay")}`}
                    {c.status === "closed" && ` · ${t("consultations.statusClosed")}`}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
