// SPDX-License-Identifier: Hippocratic-3.0
import { getCourtCase } from "@/services/datalake-api";
import type { CourtCase } from "@/types/jds";

type WithNames = CourtCase & { names_public?: boolean | null; short?: true };

/** A case page's court case, shared by the page (CaseDetail) and the edge prefetch (entry-server). */
export const caseCourtCaseQuery = (id: string) => ({
  queryKey: ["court-case", id] as const,
  queryFn: () => getCourtCase(id),
  // The server's short version (below): the browser asks for the rest at once,
  // and keeps what it has when the API refuses.
  staleTime: (query: { state: { data?: CourtCase } }) =>
    (query.state.data as WithNames | undefined)?.short ? 0 : 10 * 60 * 1000,
  retry: false,
});

/**
 * The same for the page's HTML, which search engines read. Where the API does not
 * say that the names are public, only these fields go in: others (parties, entity
 * ids, document titles) can name someone.
 */
export const publicCourtCaseQuery = (id: string) => ({
  queryKey: caseCourtCaseQuery(id).queryKey,
  queryFn: async (): Promise<CourtCase> => {
    const full: WithNames = await getCourtCase(id);
    if (full.names_public === true) return full;
    const { case_number, court_identifier, case_type, category, case_status } = full;
    const { registration_date_ad, registration_date_bs, verdict_date_ad, verdict_date_bs } = full;
    return {
      short: true,
      case_number, court_identifier, case_type, category, case_status,
      registration_date_ad, registration_date_bs, verdict_date_ad, verdict_date_bs,
    } as WithNames;
  },
});
