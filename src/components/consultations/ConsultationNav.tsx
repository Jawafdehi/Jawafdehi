import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { BarChart3, Flag, MessageSquare } from "@/components/icons";
import { analysisPath, consultationPath, hasAnalysis, issuesPath } from "@/lib/consultations/analysis";
import { cn } from "@/lib/utils";

export type ConsultationPage = "draft" | "issues" | "analysis";

/**
 * Links between a consultation's pages: the draft (where people comment), the
 * issues people face (where they add their own) and Jawafdehi's analysis. Renders
 * nothing for a consultation without an analysis, so the draft page needs no
 * condition of its own.
 */
export function ConsultationNav({ slug, current }: Readonly<{ slug: string; current: ConsultationPage }>) {
  const { t } = useTranslation();
  if (!hasAnalysis(slug)) return null;
  const items = [
    { key: "draft" as const, to: consultationPath(slug), label: t("consultations.nav.draft"), Icon: MessageSquare },
    { key: "issues" as const, to: issuesPath(slug), label: t("consultations.nav.issues"), Icon: Flag },
    { key: "analysis" as const, to: analysisPath(slug), label: t("consultations.nav.analysis"), Icon: BarChart3 },
  ];
  return (
    <nav aria-label={t("consultations.nav.label")} className="flex flex-wrap gap-1 rounded-lg border border-border bg-background p-1">
      {items.map(({ key, to, label, Icon }) => {
        const active = key === current;
        return (
          <Link
            key={key}
            to={to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
