import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { CaseSectionHeading } from "@/components/case-detail/case-section-heading";
import { casePath } from "@/lib/case-links";
import { caseRelatedCasesQuery } from "@/queries/related-cases";
import type { Case } from "@/types/jds";

/**
 * "Related cases" on a case page: up to ten published cases sharing its charge,
 * district or offence type (lib/case-related.ts). Plain links, rendered at the
 * edge, so a crawler can walk from any case to its neighbours.
 *
 * Renders nothing while loading, on error or when there is nothing to show: the
 * block is optional and must never hold up or break the page.
 */
export function CaseRelatedCases({
  item,
}: Readonly<{ item: Pick<Case, "slug" | "tags" | "offence_type" | "case_type" | "entities"> }>) {
  const { t } = useTranslation();
  const { data } = useQuery({
    ...caseRelatedCasesQuery(item),
    enabled: Boolean(item.slug),
    retry: false,
    staleTime: 10 * 60 * 1000,
  });

  if (!data?.length) return null;

  return (
    <section aria-labelledby="case-related-cases-heading" className="print:hidden">
      <CaseSectionHeading>
        <span id="case-related-cases-heading">{t("caseDetail.relatedCases")}</span>
      </CaseSectionHeading>
      <ul className="space-y-2">
        {data.map((row) => (
          <li key={row.slug}>
            <Link
              to={casePath(row.slug)}
              className="text-[17px] leading-7 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {row.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
