// Unified platform search contract (Think-Big unified search).
// One ranked, typed, bilingual result set across entities, materials, court
// cases, and PUBLISHED Jawafdehi cases. Served by GET /api/search/.

import type { CaseImage, CaseStage, CaseTrack } from "./jds";
import type { CaseSeriesRef } from "./series";

// The four indexed result domains. "all" is a UI-only sentinel (sent as "no type
// filter"); it is never a value the backend returns on a result.
export type ArchiveSearchResultType =
  | "entity"
  | "material"
  | "courtcase"
  | "case"
  // A case series (one affair's cases grouped). Served once the API's series
  // index deploys; until then the API returns no such hits and no count.
  | "series";

export type ArchiveSearchType = "all" | ArchiveSearchResultType;

// `featured` orders by the editorial `weight` on Case, then newest-by-case-date.
// It began as a homepage-only curation mode, but the archive search offers it too
// and defaults to it while browsing: with no query text every document scores the
// same, so `relevance` there is not a ranking at all — just the `iri` tiebreaker,
// i.e. alphabetical by slug. Non-case records carry no weight and tie at 0, so
// they fall through to newest-first.
export type ArchiveSearchSort = "relevance" | "newest" | "oldest" | "title" | "featured" | "amount";

// Bilingual text: either side may be null (a record can carry only one script).
export interface BilingualText {
  ne: string | null;
  en: string | null;
}

export interface ArchiveSearchParams {
  q?: string;
  type?: ArchiveSearchResultType;
  // CORPUS SCOPE, not a refine facet: restrict to one material publishing source
  // (the `/material/<source>/<ident>` IRI segment). This is the token the curated
  // series registry in `data/material-series.ts` is keyed on, so one series is one
  // value. Unlike a facet it also narrows the facet counts, and the API never
  // returns the list of sources — the column mixes publishers with document forms,
  // so it is scoped against but never offered as options. Material-only.
  source?: string[];
  // CORPUS SCOPE one level finer: the document KIND within a source. Needed
  // because `source` alone cannot identify a shelf when one token holds many
  // kinds — every Auditor General document is `official_report` and only 18 of
  // 228 are annual reports. Built by `seriesScope`, never assembled by hand.
  // Material-only.
  dataset_bucket?: string[];
  // The negation: everything in the source EXCEPT these kinds. Repeated values
  // union into one exclusion. A document with no kind is NOT excluded, so a
  // complement shelf catches it.
  dataset_bucket_exclude?: string[];
  // Exact-match refine facets (each a repeatable query param).
  entity_type?: string[];
  case_type?: string[];
  tags?: string[];
  // Cases-only: where a case came from and where it has got to. Derived by the
  // API at index time (cases.search_index.case_origin / case_stage).
  case_origin?: string[];
  case_stage?: string[];
  // Cases-only SCOPE (never a facet): the kind of field office a case is linked
  // to, derived by the API from its bound organizations' names. The /browse
  // office hubs send it; an API that predates it ignores it.
  office_type?: string[];
  // Case-list lifecycle facet. API param is `status`; OpenSearch field is `case_status`.
  status?: string[];
  // Court-case location facets. They are meaningful only for court records, so
  // ArchiveSearch discards them for every other record type before a request.
  court?: string[];
  court_type?: string[];
  district?: string[];
  province?: string[];
  // What KIND of document a material is — the closed MaterialType vocabulary.
  // MATERIAL-ONLY, and closed on the API side: an unlisted token is a 400, not an
  // empty page, so ArchiveSearch discards it for every other record type.
  material_type?: string[];
  // Record-date bounds, Gregorian YYYY-MM-DD, both inclusive. The shared indexed
  // `date`, so unlike the बिगो bounds these are meaningful for cases, materials
  // and court cases alike — but entities carry no date, and a document with none
  // cannot match a range clause, so any bound narrows to dated records only.
  date_from?: string;
  date_to?: string;
  // बिगो (alleged embezzled amount, whole NPR) range bounds — the one refine
  // control that is not exact-match. Both inclusive. CASE-ONLY: no entity,
  // material or court-case document carries an amount, so either bound also
  // excludes every non-case result and must be paired with `type: "case"`.
  // Cases with no recorded amount (~9% of the corpus) are excluded by any bound.
  bigo_min?: number;
  bigo_max?: number;
  sort?: ArchiveSearchSort;
  page?: number;
  page_size?: number;
  // Opaque deep-paging cursor (next_cursor from a prior response).
  cursor?: string;
  // Default true server-side. `false` skips every aggregation: `counts`,
  // `facets` and `extents` come back empty. Only `withHeldFacets` sets it, for a
  // later page of a result set whose facets it already holds.
  include_facets?: boolean;
  // The listing collapse: on a case-only browse each public case series comes
  // back as ONE `type: "series"` result in place of its member cases. The
  // homepage grid and the /cases browse send it; nothing else does. An API
  // that predates it ignores the param and returns plain cases.
  collapse_series?: boolean;
}

export interface SearchFacetItem {
  name: string;
  count: number;
}

// The refine facets the unified service aggregates (the `role` facet from the
// legacy contract is intentionally gone — relationship data is not indexed).
export interface ArchiveSearchFacets {
  entity_type: SearchFacetItem[];
  case_type: SearchFacetItem[];
  tags: SearchFacetItem[];
  status: SearchFacetItem[];
  // Absent from a response served before the API gained them, hence optional.
  case_origin?: SearchFacetItem[];
  case_stage?: SearchFacetItem[];
  court: SearchFacetItem[];
  court_type: SearchFacetItem[];
  district: SearchFacetItem[];
  province: SearchFacetItem[];
  material_type: SearchFacetItem[];
}

export interface CaseSearchCardEntity {
  nes_id: string | null;
  display_name: string | null;
  entity_type: string | null;
  type: string;
  outcome?: string | null;
  notes?: string | null;
}

export interface CaseSearchCard {
  slug: string | null;
  title: string;
  short_description: string | null;
  key_allegations: string[];
  tags: string[];
  /** DEPRECATED alias of `offence_type`. */
  case_type: string | null;
  /** The renamed `case_type`. Optional: a doc only gains it on reindex. */
  offence_type?: string | null;
  /** Which prosecution route the case took. Optional for the same reason. */
  case_track?: CaseTrack | null;
  /** DELIBERATELY the OLD three-value vocabulary: the indexer keeps writing it
   * so deployed card badges do not break. The six-value lifecycle lives on the
   * case API's own `status`. */
  status: "ongoing" | "closed" | "others";
  /** Every pass of the case through a forum, denormalized at reindex time.
   * Optional, not just nullable: docs indexed before this field existed carry
   * no key at all and stay that way until their next reindex. */
  stages?: CaseStage[];
  /** Derived AD span of the whole case. Optional for the same reason. */
  proceedings_started_on?: string | null;
  proceedings_decided_on?: string | null;
  /** DEPRECATED single range, superseded by `stages`. Do not read. */
  case_start_date?: string | null;
  case_end_date?: string | null;
  bigo: number | null;
  /** Card ladder, denormalized into the index doc at reindex time.
   *
   * Optional, not just nullable: docs indexed before this field existed carry
   * no `thumbnail` key at all, and they stay that way until their next reindex.
   */
  thumbnail?: CaseImage | null;
  /** DEPRECATED bare URLs; the fallback for cases with no uploaded image. */
  thumbnail_url: string | null;
  banner_url: string | null;
  timeline: Array<Record<string, unknown>>;
  entities: CaseSearchCardEntity[];
  /** The public series this case belongs to. Optional: absent until the API's
   * case-series change deploys and the case is reindexed. */
  series?: CaseSeriesRef[];
}

// One side of a court case, as the search index stores it.
//
// `names` is CAPPED by the indexer (JawafdehiAPI `PARTY_NAME_CAP`, 5 today) and
// `total` is not, so the two disagree on a case with many parties — and that is
// the point: `total` is what a "+N others" affordance has to count from, or it
// silently stops at the cap. It can also be 0 with an empty `names`, for a side
// the record simply never named.
export interface SearchResultPartySide {
  names: string[];
  total: number;
}

// Party names for a court-case hit, attributed to a side. Both keys are written
// together, but each is optional here: a side the API could not attribute is
// dropped rather than guessed at, since a wrong party on a court record is
// worse than a missing one.
export interface SearchResultParties {
  plaintiff?: SearchResultPartySide;
  defendant?: SearchResultPartySide;
}

// Type-specific metadata the service surfaces in the `extra` blob (all optional).
export interface SearchResultExtra {
  date?: string;
  date_bs?: string;
  type?: string;
  case_type?: string;
  case_status?: string;
  court?: string;
  // Court tier: "district" | "high" | "special" | "supreme". Typed wide
  // because it is promoted from a top-level index field and so is absent on
  // documents indexed before that field existed — see `courtTypeValue`.
  court_type?: string;
  case_number?: string;
  // Optional for a stronger reason than the rest of this blob: unlike `court`,
  // which every court-case document has ever carried, `parties` was added to
  // the indexer later, so a document only gains it on reindex. Until the index
  // is rebuilt this key is simply absent — the cards must render without it.
  parties?: SearchResultParties;
  // Material-only: the document KIND, so a card can name the shelf the document
  // actually belongs to rather than inferring it from `source` — which is wrong
  // for most of a mixed corpus. Served from the document's stored JSON-LD, so
  // it is present from the moment the kind was ingested, not only after a
  // reindex. Absent on every material that carries no kind at all.
  dataset_bucket?: string;
  // Material-only, AG charge sheets: the machine-extracted offence line, the
  // body the sheet was filed with, and the बिगो (API
  // `materials.charge_sheet_metadata`). Absent on every other material, and on
  // charge sheets the extractor withheld (sensitive cases included).
  case_subject?: string;
  court_name?: string;
  claimed_amount_npr?: number;
  // Case-only: the court registration date (AD), served for every case hit.
  proceedings_started_on?: string | null;
  // Case-only: the office kinds the case is linked to (the office_type scope).
  // Absent on an API that predates the scope, which is how a hub tells that
  // the scope was silently ignored.
  office_type?: string[];
  // Subject geography: the districts a record is about (title-case API names).
  district?: string[];
  // Entity-only: the record's picture (schema.org image/logo), once the indexer
  // carries it. Until then the card fetches the record for persons and
  // organisations — see EntityResultCard.
  image?: string;
}

// One result hit — the common envelope every type shares. Rich per-result
// relational detail (case entities, role counts, etc.) is NOT in the index; the
// result card hydrates it lazily from the owning-app detail APIs when needed.
export interface ArchiveSearchResult {
  type: ArchiveSearchResultType;
  // IRI for entity/material; synthesized id/slug-bearing IRI for courtcase/case.
  id: string;
  // Backend-provided origin tag (part of the /api/search response contract).
  source_app: "nes" | "ngm" | "jawafdehi";
  title: BilingualText;
  snippet: BilingualText;
  score: number;
  // Frontend navigation URL (may be the IRI itself for material/courtcase).
  url: string;
  // Owning-app detail API (null for entities/materials with no public detail API).
  api_url: string | null;
  matched_fields: string[];
  extra: SearchResultExtra;
  // Present for case hits after the jawafdehi-cases card-payload enrichment. Older
  // cached/indexed docs may omit it, so callers must keep a safe fallback.
  //
  // A "series" hit carries a DIFFERENT card shape (SeriesSearchCard in
  // types/series.ts); read it only through `seriesCardOf` in lib/case-series.ts,
  // which checks the type and the shape.
  card?: CaseSearchCard;
}

// Per-type result counts (distinct from the refine facets above).
export interface ArchiveSearchCounts {
  entity: number;
  material: number;
  courtcase: number;
  case: number;
  /** Absent until the API's series index deploys: the series tab hides until then. */
  series: number;
}

// Corpus extent of a range-filterable field — the SCALE a range control needs,
// as distinct from the term buckets in `facets`. Keyed by request-param prefix:
// `bigo` covers `bigo_min`/`bigo_max`. Computed by a `global` aggregation, so it
// is a fixed property of the corpus and does NOT narrow with the active range —
// otherwise dragging a thumb inward would pull the track in behind it.
export interface SearchRangeExtent {
  min: number;
  max: number;
  /** Documents carrying a recorded value at all — the rest any bound excludes. */
  count: number;
}

export interface ArchiveSearchResponse {
  query: string;
  lang: string;
  sort: ArchiveSearchSort;
  page: number;
  page_size: number;
  count: number;
  counts: Partial<ArchiveSearchCounts>;
  facets: ArchiveSearchFacets;
  // Optional: older cached responses and test fixtures predate it.
  extents?: Partial<Record<"bigo", SearchRangeExtent>>;
  results: ArchiveSearchResult[];
  next_cursor: string | null;
  // Only on a request that sent `collapse_series`: whether the API applied it,
  // and the number of CASES that matched. With the collapse on, `count` counts
  // results (a series is one) and drives the pager; `case_count` is what a
  // "N cases" label should say, so it does not shrink when cases collapse.
  collapse_series?: boolean;
  case_count?: number;
  // A single suggested spelling for the query, or null when there is nothing to
  // suggest. The backend offers one on either of two conditions: the search
  // returned nothing, OR it returned only fuzzy matches — meaning no result
  // matched the query as typed, so the hits have no exactly-matching anchor. A
  // correctly spelled query that found real records never carries one.
  //
  // So it is NOT only an empty-state affordance: `?q=coruption` returns 199 real
  // records AND a suggestion of "corruption". Render it in both cases.
  //
  // EXPECT IT TO COME AND GO, and do not treat that as a bug. The second
  // condition is judged from the returned page — the backend reads which of its
  // two recall routes matched each hit — so it is only asked on the FIRST page of
  // a RELEVANCE-sorted search, the one place where "the exact matches come first"
  // makes a page speak for the whole result set. Page 2, or a switch to
  // `newest`/`oldest`/`title`/`featured`, therefore returns null for a query that
  // carried a suggestion on page 1. That is deliberate: the backend declines to
  // argue with results it cannot verify. The first condition (no results at all)
  // reads the total, so it is unaffected by page or sort.
  //
  // This matches how the page requests search anyway — a typed query defaults to
  // `relevance` (see `parseParams`) — so the common path is unaffected.
  //
  // Never apply it automatically. Silently rewriting a search for a person's name
  // in an accountability archive would show the reader records about someone they
  // did not ask about, with no indication it happened. It is an offer the reader
  // accepts. Optional in the type because older cached responses / mocks omit it.
  did_you_mean?: string | null;
  // Ephemeral per-response id (not a user/session id). Echoed back on a result
  // click (POST /api/search/click) to join query → clicked result server-side.
  // Optional: older cached responses / mocks may omit it.
  search_id?: string;
}
