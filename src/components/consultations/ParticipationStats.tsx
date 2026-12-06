import { useTranslation } from "react-i18next";

import { MessageSquare, Plus, ThumbsUp } from "@/components/icons";
import { approvedCommentCount } from "@/lib/consultations/section-tree";
import type { ConsultationDetail } from "@/types/consultation";

interface ParticipationStatsProps {
  consultation: ConsultationDetail;
  /** Thumbs-up across all issues; omitted where the page does not load them. */
  supports?: number;
  formatNumber: (n: number) => string;
}

/** How many people have taken part so far (published comments and issues; thumbs-up), as highlighted tiles. */
export function ParticipationStats({ consultation, supports, formatNumber }: Readonly<ParticipationStatsProps>) {
  const { t } = useTranslation();
  const tiles = [
    { key: "comments", icon: MessageSquare, count: approvedCommentCount(consultation) },
    { key: "issues", icon: Plus, count: consultation.issue_count ?? 0 },
    ...(supports !== undefined ? [{ key: "supports", icon: ThumbsUp, count: supports }] : []),
  ];
  return (
    <ul
      aria-label={t("consultations.participation.label")}
      className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      data-testid="participation"
    >
      {tiles.map(({ key, icon: Icon, count }) => (
        <li key={key} className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3">
          <Icon aria-hidden="true" className="h-6 w-6 shrink-0 text-primary" />
          <div className="leading-tight">
            <span className="block text-2xl font-bold tabular-nums text-primary md:text-3xl">{formatNumber(count)}</span>
            <span className="text-sm font-medium text-foreground">
              {t(`consultations.participation.${key}`, { count })}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
