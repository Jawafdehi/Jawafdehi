import { Link } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { useCaseworkAuth } from "@/context/CaseworkAuthContext";
import { consultationsApi } from "@/services/consultations-api";
import "@/i18n/lazy/consultations";

/**
 * /admin/consultations — every public consultation, with how many comments wait
 * for review, each linking to its moderation queue. The sidebar's way in: the
 * queue itself lives at /admin/consultations/:slug/moderation.
 */
export default function ConsultationsIndex() {
  const { t, i18n } = useTranslation();
  const { isModerator } = useCaseworkAuth();
  const ne = i18n.language === "ne";

  const { data: consultations = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["consultations"],
    queryFn: () => consultationsApi.list(),
    enabled: isModerator,
  });

  const pending = useQueries({
    queries: consultations.map((c) => ({
      queryKey: ["consultation-moderation", c.slug, "pending"] as const,
      queryFn: () => consultationsApi.moderationQueue(c.slug, "pending"),
      enabled: isModerator,
    })),
  });

  if (!isModerator) {
    return <p className="p-6 text-sm text-muted-foreground">403</p>;
  }

  return (
    <div className="space-y-5 p-4 md:p-6">
      <h1 className="text-xl font-semibold">{t("consultations.admin.indexTitle")}</h1>

      {isLoading && <p className="text-sm text-muted-foreground">…</p>}
      {isError && (
        <p className="text-sm text-destructive">
          {t("consultations.admin.queueFailed")}{" "}
          <button type="button" className="underline" onClick={() => void refetch()}>
            {t("consultations.admin.retry")}
          </button>
        </p>
      )}
      {!isLoading && !isError && consultations.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("consultations.admin.empty")}</p>
      )}

      <ul className="divide-y divide-border rounded-lg border border-border">
        {consultations.map((c, i) => {
          const count = pending[i]?.data?.length;
          const title = (ne ? c.title_ne : c.title_en) || c.title_ne;
          return (
            <li key={c.slug}>
              <Link
                to={`/admin/consultations/${c.slug}/moderation`}
                className="flex items-center justify-between gap-4 p-4 hover:bg-muted/50"
              >
                <div className="min-w-0">
                  <p className="font-medium">{title}</p>
                  <p className="text-xs text-muted-foreground">
                    {t(`consultations.admin.status.${c.status}`)} · {t("consultations.admin.deadline")}{" "}
                    {ne && c.deadline_bs ? c.deadline_bs : c.deadline}
                  </p>
                </div>
                <span
                  className={
                    count
                      ? "shrink-0 rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground"
                      : "shrink-0 text-xs text-muted-foreground"
                  }
                >
                  {count === undefined ? "…" : t("consultations.admin.pendingCount", { count })}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
