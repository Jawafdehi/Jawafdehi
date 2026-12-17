/**
 * Test fixture: where the API files each source (`folder` / `subfolder` on
 * /api/document-sources/), as migration 0015 of JawafdehiAPI set it in
 * production on 18 Nov 2026 (JAW-87), plus the sources the registry has filed
 * since (checked on the live API, 21 Nov 2026), re-filed by tier by JawafdehiAPI
 * migration 0027 (18 Dec 2026). Tests build catalogue rows with
 * `filedRow` so the archive tree places shelves the way production does.
 */

export const PRODUCTION_FOLDERS: Record<string, readonly [string, string?]> = {
  nkp: ["judiciary"],
  judiciary_report: ["judiciary"],
  kanun_patrika: ["judiciary"],
  special_court_order: ["judiciary"],
  court_order: ["judiciary"],
  court_filing: ["judiciary"],
  ciaa_press_release: ["government", "constitutional"],
  press_release: ["government", "constitutional"],
  ciaa_annual_report: ["government", "constitutional"],
  ag: ["government", "constitutional"],
  charge_sheet: ["government", "constitutional"],
  attorney_general_report: ["government", "constitutional"],
  official_report: ["government", "constitutional"],
  cabinet_decision: ["government", "ministries"],
  bolpatra: ["government", "departments"],
  ppmo: ["government", "departments"],
  ppmo_blacklist: ["government", "departments"],
  dfmis: ["government", "ministries"],
  dri: ["government", "departments"],
  dmli: ["government", "departments"],
  nepal_police: ["government", "departments"],
  moha: ["government", "ministries"],
  nhrc: ["government", "constitutional"],
  psc: ["government", "constitutional"],
  trc: ["government", "public_bodies"],
  nea: ["government", "public_bodies"],
  election_commission: ["government", "constitutional"],
  "province/koshi": ["provinces", "koshi"],
  nrb: ["government", "regulators"],
  sebon: ["government", "regulators"],
  nia: ["government", "regulators"],
  nta: ["government", "regulators"],
  erc: ["government", "regulators"],
  parliament_pac: ["parliament"],
  legal_corpus: ["laws"],
  legal_template: ["laws"],
  rajpatra: ["laws"],
  news: ["news"],
  ratopati: ["news"],
  news_setopati: ["news"],
  news_shilaptra: ["news"],
  occrp: ["news"],
  social_media: ["news"],
  us_court: ["international"],
  us_sec: ["international"],
  us_doj: ["international"],
  document: ["others"],
  nrna: ["nrna"],
  palika: ["local"],
  koshi_province: ["provinces", "koshi"],
  lumbini_cabinet: ["provinces", "lumbini"],
};

/** A catalogue row with the folder production gives its source (others if unknown). */
export function filedRow<T extends { source: string }>(row: T): T & { folder: string; subfolder: string | null } {
  const [folder, subfolder] = PRODUCTION_FOLDERS[row.source] ?? ["others"];
  return { ...row, folder, subfolder: subfolder ?? null };
}
