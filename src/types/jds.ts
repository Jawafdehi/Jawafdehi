/**
 * Jawafdehi API (JDS) Types
 * 
 * Type definitions for the accountability and cases API.
 *
 * Reference: Jawafdehi_Public_Accountability_API.yaml
 * Served by the unified monolith under `/api` (see services/jds-api.ts).
 */

import type { CaseSeriesRef } from "./series";

// ============================================================================
// Enums
// ============================================================================

export type CaseType =
  | 'CORRUPTION'
  | 'BRIBERY'
  | 'FORGERY'
  | 'EMBEZZLEMENT'
  | 'ABUSE_OF_OFFICE'
  | 'MONEY_LAUNDERING'
  | 'ILLEGAL_PROPERTY'
  | 'EXAM_RIGGING'
  | 'TAX_EVASION'
  | 'BANKING_OFFENCE';

export type CaseState =
  | 'DRAFT'
  | 'IN_REVIEW'
  | 'PUBLISHED'
  | 'CLOSED';

/** Lifecycle of the proceedings, derived server-side. Distinct from `state`,
 * which is our editorial workflow (DRAFT/IN_REVIEW/PUBLISHED/CLOSED). */
export type CaseStatus =
  | 'ongoing'
  | 'under_investigation'
  | 'concluded'
  | 'others'
  | 'withdrawn'
  | 'dormant';

/** Which prosecution/adjudication route the case travelled. */
export type CaseTrack =
  | 'ciaa'
  | 'money_laundering'
  | 'public_prosecutor'
  | 'writ'
  | 'arbitration'
  | 'other';

/** The closed stage vocabulary. A value outside it does not render. */
export type CaseStageName =
  | 'investigation'
  | 'initial'
  | 'appeal'
  | 'review'
  | 'other';

export type DocumentSourceType =
  | 'LEGAL_COURT_ORDER'
  | 'LEGAL_PROCEDURAL'
  | 'OFFICIAL_GOVERNMENT'
  | 'FINANCIAL_FORENSIC'
  | 'INTERNAL_CORPORATE'
  | 'MEDIA_NEWS'
  | 'INVESTIGATIVE_REPORT'
  | 'PUBLIC_COMPLAINT'
  | 'LEGISLATIVE_DOC'
  | 'SOCIAL_MEDIA'
  | 'OTHER_VISUAL';

export const DocumentSourceTypeKeys: Record<DocumentSourceType, string> = {
  LEGAL_COURT_ORDER: 'sourceType.LEGAL_COURT_ORDER',
  LEGAL_PROCEDURAL: 'sourceType.LEGAL_PROCEDURAL',
  OFFICIAL_GOVERNMENT: 'sourceType.OFFICIAL_GOVERNMENT',
  FINANCIAL_FORENSIC: 'sourceType.FINANCIAL_FORENSIC',
  INTERNAL_CORPORATE: 'sourceType.INTERNAL_CORPORATE',
  MEDIA_NEWS: 'sourceType.MEDIA_NEWS',
  INVESTIGATIVE_REPORT: 'sourceType.INVESTIGATIVE_REPORT',
  PUBLIC_COMPLAINT: 'sourceType.PUBLIC_COMPLAINT',
  LEGISLATIVE_DOC: 'sourceType.LEGISLATIVE_DOC',
  SOCIAL_MEDIA: 'sourceType.SOCIAL_MEDIA',
  OTHER_VISUAL: 'sourceType.OTHER_VISUAL',
};

// ============================================================================
// Main Types
// ============================================================================

// Verdict outcome of a case<->entity relationship. Distinct from `type` (the
// role): 'charged' is the default/undecided state; 'acquitted' is essential —
// "not convicted" cannot distinguish acquitted from pending.
/** `remanded` (बदर गरी पुनः इन्साफ) is NON-terminal: an appeal court quashed
 * the verdict and sent the case back. It must be carried, not coerced — the
 * API derives a case's lifecycle from it, and the editor saves the roster as
 * a whole-list replace, so a value this union does not know is a value the
 * next save deletes. */
export type EntityOutcome =
  | "charged"
  | "convicted"
  | "acquitted"
  | "abated"
  | "remanded";

/** Who made a photo. `url` is the page it came from; both extras may be "". */
export interface ImageCredit {
  text: string;
  url: string;
  license: string;
}

/** A case image, pre-rendered by the backend into a responsive width ladder.
 *
 * Everything an `<img>` needs except `sizes`, which is per-layout and so belongs
 * to whichever component is doing the rendering. Feed `srcset` to the browser and
 * let it pick; `src` is the largest tier, for consumers that ignore srcset.
 *
 * `width`/`height` describe that largest tier. Set them on the `<img>` so the
 * browser reserves the right box before the bytes land — without them a case list
 * reflows as each card's image arrives.
 */
export interface CaseImage {
  src: string;
  /** `"<url> 400w, <url> 800w, …"`, ascending. */
  srcset: string;
  width: number;
  height: number;
  alt: string;
  credit?: ImageCredit | null;
}

export interface JawafEntity {
  // Numeric primary key is NOT returned by the backend for case-bound entities
  // (the case serializer keys entity binds on `nes_id`); optional for the rare
  // callers that still carry a synthesized id. Prefer `nes_id` for lookups/links.
  id?: number;
  nes_id: string | null; // Entity ID from Nepal Entity Service
  display_name: string | null; // Display name for the entity
  type?: string; // Relationship type: 'accused', 'alleged', 'related', 'witness', 'location', 'respondent', 'petitioner', etc.
  entity_type?: string; // schema.org type of the entity ('Person', 'Organization', 'Place', 'AdministrativeArea,jawafdehi:District', ...); lets the UI pick a glyph before the record resolves
  outcome?: EntityOutcome | null; // Verdict — only on 'accused'; null for every other role
  notes?: string; // Additional notes about the relationship
  related_cases?: EntityCaseRelationship[]; // Unified case links with relation metadata
  /**
   * The party's name in both scripts. DETAIL PAYLOAD ONLY — `GET /api/cases/`
   * (the list) omits it deliberately, so treat it as absent rather than empty
   * anywhere a case could have come from the list. Either side may be null when
   * the record carries only one script, and both are null for an entity that has
   * been merged away (the API gates these on the entity still being live).
   *
   * Prefer this over `display_name`, which is whichever single language the
   * backend found first and cannot tell you which one it was.
   */
  name?: { en: string | null; ne: string | null };
  /** Picture URL, detail payload only. Null for most parties — the kind glyph is the common case. */
  image?: string | null;
}

export interface EntityCaseRelationship {
  case_id: number;
  relation_type: string;
  outcome?: EntityOutcome | null; // Verdict — only on 'accused'; null otherwise
  notes: string;
}

/** One pass of a case through one forum.
 *
 * A case is not one date range: a published case runs 12 dockets across 8
 * courts on three tiers, and a Supreme Court writ has no lower instance at all.
 * Every date is AD `YYYY-MM-DD`; either end may be absent (a stage with no
 * `end` has not concluded).
 */
export interface CaseStage {
  stage: CaseStageName;
  start?: string | null;
  end?: string | null;
  /** Canonical court-case @id IRI this stage was heard under. */
  courtcase_iri?: string | null;
  /** The forum, when it is not a court (an investigating body). */
  body?: string | null;
  /** Present only when `stage` is `other`. */
  label?: string | null;
  /** PUBLIC free text (<=500 chars), Nepali-first: why a stage has no end. */
  notes?: string | null;
}

export interface CaseDates {
  stages: CaseStage[];
}

export interface TimelineEntry {
  date: string; // AD ISO date format
  title: string;
  description: string;
  date_bs?: string; // Bikram Sambat date (YYYY-MM-DD), as recorded in the source
  end_date?: string; // AD ISO date; present when the event spans a period
  end_date_bs?: string; // Bikram Sambat date (YYYY-MM-DD) for the span's end
}

/**
 * Resolved material embedded on each case-detail evidence entry.
 *
 * The case DETAIL serializer enriches every CaseMaterialReference with the
 * resolved NGM material: `{display_name, material_type, urls}` (a stub with
 * null fields / empty urls when the material can't be resolved). `urls` is the
 * roled link list (RAW/PERMALINK/MARKDOWN/…). See cases/serializers.py
 * CaseDetailSerializer.get_evidence.
 */
export interface EvidenceMaterial {
  display_name: string | null;
  material_type: string | null;
  urls: SourceLink[];
  // Added by the API with the case-sources redesign; absent on older payloads.
  /** Bikram Sambat date "YYYY-MM-DD" (or partial), when the archive records one. */
  date?: string | null;
  /** AD date "YYYY-MM-DD", when that is what the archive records. */
  date_ad?: string | null;
  /** The material's own description (publisher, case numbers, judges…). */
  description?: string | null;
  /** The archive's classification, e.g. NEWS, COURT_ORDER, COURT_FILING_OTHER. */
  source_type?: string | null;
  /** Originals we hold but have not published yet, pending redaction. */
  withheld?: { pdf: boolean; transcript: boolean } | null;
  /** We hold the original file, but it is not public. Sent only when true. */
  pdf_closed?: boolean;
  /** Court identifier ("supreme", "patanhc") for court records. */
  court?: string | null;
  /** Who published it (a YouTube channel, a person), when the archive records one. */
  author?: { name: string; url: string | null } | null;
}

/**
 * A case evidence entry: a reference to a material (`material_iri`) plus a
 * per-case note (`additional_details`). The DETAIL endpoint additionally embeds
 * the resolved `material`; the LIST endpoint omits it.
 */
export interface EvidenceEntry {
  material_iri: string;
  additional_details: string;
  material?: EvidenceMaterial;
}

export interface CourtCaseHearing {
  id: number;
  case_number: string;
  court_identifier: string;
  hearing_date_bs: string;
  hearing_date_ad: string;
  bench: string | null;
  bench_type: string;
  judge_names: string | null;
  lawyer_names: string | null;
  serial_no: string;
  case_status: string;
  decision_type: string;
  remarks: string;
}

export interface CourtCaseEntity {
  id: number;
  case_number: string;
  court_identifier: string;
  side: string;
  name: string;
  address: string | null;
  nes_id: string | null;
}

export interface CourtCase {
  case_number: string;
  court_identifier: string;
  registration_date_bs: string | null;
  registration_date_ad: string | null;
  case_type: string | null;
  division: string | null;
  category: string | null;
  section: string | null;
  plaintiff: string | null;
  defendant: string | null;
  original_case_number: string;
  case_id: string | null;
  priority: string | null;
  registration_number: string;
  case_status: string | null;
  verdict_date_bs: string | null;
  verdict_date_ad: string | null;
  verdict_judge: string | null;
  /** Structured outcome (the API filters it to its closed enum, else null). */
  verdict_type?: string | null;
  /**
   * Dates the API found impossible, e.g. "registration_date_future" or
   * "verdict_date_future" (a typo in the court's register). Usually []; ABSENT
   * on an older API. Read through lib/court-date-warnings, which also checks
   * the dates itself.
   */
  date_warnings?: string[];
  status: string;
  /** The court document this record was read from (a /material/ IRI or path). */
  material_id?: string | null;
  // Sub-resources present only on the assembled "full" shape (getCourtCaseFull).
  // The composite-key core endpoint (getCourtCase) omits them entirely, so every
  // reader must treat them as optional and default to [].
  hearings?: CourtCaseHearing[];
  entities?: CourtCaseEntity[];
  /**
   * The court orders this case references (JAW-76), oldest first (undated last). Always present
   * on an API that ships the field (possibly []); ABSENT on an older API, which
   * every reader must treat the same as an empty list.
   */
  orders?: CourtCaseOrder[];
  /** The AG charge sheets linked to this case, oldest first; absent on an older API. */
  charge_sheets?: CourtCaseChargeSheet[];
  /**
   * The case's appeal history across courts, first court first (JAW-1); `[]` when
   * the case is in none. ABSENT on an API older than the appeal-links table, which
   * readers treat the same as `[]`. Linked by Jawafdehi, not the court.
   */
  court_chain?: CourtChainStep[];
  /** Says the links are Jawafdehi's, not the court's. */
  court_chain_note?: string;
}

/** One case a chain step was appealed from, with its own probability. */
export interface CourtChainSource {
  /** e.g. `https://jawafdehi.org/courtcase/special/075-cr-0048`. */
  courtcase_iri: string;
  /** Estimated chance (0-1) that this link is correct. */
  probability: number;
}

/**
 * One court case in an appeal history. Never names a party.
 *
 * `appealed_from` with one entry is a plain link. With several, it is either a
 * set ("appeal of ONE of these"; each candidate's probability is below the
 * step's, which is their sum) or an appeal of EACH of them (the step's
 * probability is the lowest of theirs).
 */
export interface CourtChainStep {
  /** `initial` for the first court; `appeal` or `review` after it. */
  stage: string;
  courtcase_iri: string;
  court: string;
  case_number: string;
  case_type: string | null;
  start: string | null;
  start_bs: string | null;
  end: string | null;
  end_bs: string | null;
  verdict_type: string | null;
  /** True for the case the page is about. */
  this_case: boolean;
  /** Absent on `initial` steps. */
  probability?: number;
  /** Absent on `initial` steps. */
  appealed_from?: CourtChainSource[];
  linked_on?: string;
}

/**
 * What kind of court order a listed order is. The API sends `verdict` (the case
 * is decided) or `order`; `judgment` is a tolerated alias of `verdict`, and
 * `unknown` is the frontend's own fallback label for anything else.
 */
export type CourtCaseOrderKind = "verdict" | "judgment" | "order" | "unknown";

/**
 * One entry in a court case's order list. Deliberately carries no title: an
 * order's title names the parties, so the list shows only kind and date.
 */
export interface CourtCaseOrder {
  /** Material IRI, e.g. `https://jawafdehi.org/material/court_order/special.076-cr-0438`. */
  iri: string;
  /**
   * One of {@link CourtCaseOrderKind} today. Typed as string so a kind the API
   * adds later still renders (as a generic "Court order").
   */
  kind: string;
  order_date_bs: string | null;
  order_date_ad: string | null;
  /** False when the order's text has not been extracted yet. */
  readable: boolean;
}

/**
 * One AG charge sheet (अभियोग पत्र) linked to a court case. No title, like an
 * order: a charge sheet's title often names the parties.
 */
export interface CourtCaseChargeSheet {
  /** Material IRI, e.g. `https://jawafdehi.org/material/ag/51595`. */
  iri: string;
  date_ad: string | null;
  date_bs: string | null;
}

/** One credited author on a case's public byline, resolved from their profile.
 *
 * Every field except the list position is PER-PERSON: the byline's only per-case
 * fact is the order these come back in. A rename therefore shows the new name on
 * every case that person wrote, which is the intended behaviour.
 */
export interface CaseAuthorCredit {
  /** Profile handle; the card links to /author/<slug> when has_public_page. */
  slug: string;
  display_name: string;
  /** Nepali name; empty when unset (fall back to display_name). */
  name_ne?: string;
  photo_url?: string;
  /** One-line role, e.g. "Caseworker" or "BALLB 4th Year Student". */
  title?: string;
  /** False for an auto-created profile nobody has filled in yet — do not link. */
  has_public_page: boolean;
  /** Casework viewers only — omitted from public reads. */
  user_id?: number;
}

/** A public social link on an author profile. Mirrors team.ts ContactType. */
export interface AuthorLink {
  type: "facebook" | "instagram" | "linkedin" | "github" | "website" | "twitter";
  value: string;
}

/** A case card on an author's profile page. */
export interface AuthorCaseSummary {
  slug: string;
  title: string;
  short_description?: string;
  case_type: string;
  thumbnail_url?: string;
  case_publish_date: string | null;
  bigo: number | null;
}

/** The public author profile at /author/<slug>. */
export interface AuthorProfile {
  slug: string;
  display_name: string;
  name_ne?: string;
  photo_url?: string;
  /** One-line role shown under the name (and on author cards). */
  title?: string;
  /** Longer biography (markdown), profile page only. */
  bio?: string;
  /** null when the author has not published an address. */
  email: string | null;
  links: AuthorLink[];
  cases: AuthorCaseSummary[];
}

/** One entry in a case's public, caseworker-curated edit history. */
export interface CaseEditHistoryEntry {
  date: string; // ISO date (AD)
  remarks: string;
}

/** A case section that can carry the "AI-generated" label. */
export type AiGeneratedSection = "description" | "key_allegations" | "timeline";

export interface Case {
  id: number;
  slug: string | null; // URL-friendly slug; older cases may not have one yet
  /** DEPRECATED alias of `offence_type`, still served this release. */
  case_type: CaseType;
  /** The offence charged — `case_type` renamed. Read this one. */
  offence_type?: CaseType;
  state: CaseState; // Current state in the workflow
  /** Lifecycle of the proceedings, derived server-side. Optional so cached
   * payloads and pre-deploy responses stay type-safe. */
  status?: CaseStatus | null;
  case_track?: CaseTrack | null;
  /** Every pass of the case through every forum. Replaces the single
   * case_start_date/case_end_date range, which could not describe a case that
   * runs several dockets across several courts. */
  dates?: CaseDates | null;
  /** Each appeal stage's `courtcase_iri` mapped to that docket's raw court
   * `verdict_type` (AFFIRMED, CLAIM_DENIED, REVERSED, ...), null while pending.
   * A verdict on the docket, not on any one defendant. */
  appeal_verdicts?: Record<string, string | null> | null;
  /** Each appeal stage's `courtcase_iri` mapped to the NES ids resolved onto
   * that docket's party rows: an accused listed here was on that appeal. */
  appeal_parties?: Record<string, string[]> | null;
  /** Derived AD dates spanning the whole case; either may be null. */
  proceedings_started_on?: string | null;
  proceedings_decided_on?: string | null;
  title: string;
  /** The case title in English, written by a caseworker; optional. `title` stays the case's title. */
  title_en?: string | null;
  short_description?: string | null;
  // DEPRECATED free-text byline, superseded by `authors` / `case_publish_date` /
  // `public_edit_history` below. Still returned, and still rendered as a
  // fallback on cases that have not been backfilled with structured authors.
  public_notes?: string | null;
  // The structured public byline. `user_id` is present only for casework
  // viewers (the editor needs it to round-trip the list through PATCH); public
  // callers get the name and credit note only.
  authors?: CaseAuthorCredit[];
  case_publish_date?: string | null; // ISO date the case first went live
  public_edit_history?: CaseEditHistoryEntry[];
  // DEPRECATED read aliases, superseded by `dates.stages` (and by the derived
  // `proceedings_started_on` / `proceedings_decided_on` where one span is all a
  // surface has room for). Optional so nothing new depends on them; do not read
  // them. The label they were rendered under, "मुद्दा मिति / Case date", read to
  // the public as when the corruption happened, which they never were.
  case_start_date?: string | null; // ISO date format
  case_end_date?: string | null; // ISO date format
  // The case images as responsive payloads, generated by Wagtail from a single
  // upload. Each falls back to the other server-side, so a case with only one
  // uploaded image gets both — null here means no image was ever uploaded, and
  // the caller should fall back to the deprecated URLs below.
  thumbnail?: CaseImage | null; // Card ladder (400/800/1200w) — home, search
  banner?: CaseImage | null; // Hero ladder (640/1280/1600w) — case detail
  // Ids of the underlying library images. Editor-only: the admin form reads
  // these back to show the current selection and PATCHes the same names.
  thumbnail_image_id?: number | null;
  banner_image_id?: number | null;
  // DEPRECATED free-text URLs, superseded by `thumbnail` / `banner` above. Bare
  // links with no renditions, so they load at whatever size they were authored
  // at. Still returned for the cases that predate the upload flow.
  thumbnail_url?: string | null;
  banner_url?: string | null;
  entities: JawafEntity[]; // Unified entity relationships with type field
  tags: string[]; // Tags for categorization (e.g., 'land-encroachment', 'national-interest')
  key_allegations: string[]; // List of key allegation statements
  /** Narrative sections written by AI and not yet reviewed by a person; each
   * gets an "AI-generated" label. Optional: absent on pre-deploy payloads,
   * which means none. */
  ai_generated_sections?: AiGeneratedSection[];
  court_cases: string[]; // Canonical court-case @id IRIs (e.g., "https://jawafdehi.org/courtcase/special/081-cr-0060"); legacy "<court>:<number>" tolerated on read
  bigo?: number | null;
  created_at: string; // ISO datetime
  updated_at: string; // ISO datetime
  // The following heavy body fields are returned only by the case DETAIL
  // endpoint. The slim LIST endpoint (CaseListSerializer) omits them, so they
  // are optional on the base shape and re-asserted as required on CaseDetail.
  description?: string; // Rich text description (HTML or Markdown)
  timeline?: TimelineEntry[];
  evidence?: EvidenceEntry[];
  notes?: string; // Internal notes (HTML or Markdown)
  missing_details?: string | null;
}

export interface CaseDetail extends Case {
  description: string;
  timeline: TimelineEntry[];
  evidence: EvidenceEntry[];
  notes: string;
  public_notes: string;
  authors: CaseAuthorCredit[];
  case_publish_date: string | null;
  public_edit_history: CaseEditHistoryEntry[];
  bigo: number | null; // Embezzled/irregular amount in NPR (null if not applicable)
  court_cases: string[] | null;
  /** The public case series containing this case (empty when none). Optional:
   * absent until the API's case-series change deploys. */
  series?: CaseSeriesRef[];
}

export type SourceLinkRole =
  | 'RAW'
  | 'MARKDOWN'
  | 'PERMALINK'
  | 'SOURCE_PAGE'
  | 'ALTERNATE';

/** A source link with an explicit role (the `urls` field shape). */
export interface SourceLink {
  link: string;
  role: SourceLinkRole;
}

// NOTE: The standalone DocumentSource resource (and its /api/sources routes)
// was removed with the "cases own no documents" ADR. Case evidence now
// references MATERIALS by @id IRI; the resolved material is embedded on each
// evidence entry (see EvidenceMaterial / EvidenceEntry above).

// ============================================================================
// API Response Types
// ============================================================================

export interface PaginatedCaseList {
  count: number;
  next: string | null;
  previous: string | null;
  results: Case[];
}

// ============================================================================
// Search/Filter Parameters
// ============================================================================

export interface CaseSearchParams {
  case_type?: CaseType;
  tags?: string;
  search?: string;
  page?: number;
  /** Server honours ?page_size= up to 200 (CasePagination). */
  page_size?: number;
  /** e.g. "-case_publish_date" (nulls last). Ignored by APIs that predate it. */
  ordering?: string;
  /** Inclusive bounds on `case_publish_date`, "YYYY-MM-DD". Ignored by APIs that predate them. */
  published_after?: string;
  published_before?: string;
}

// ============================================================================
// Statistics Types
// ============================================================================

export interface CaseStatistics {
  published_cases: number;
  entities_tracked: number;
  cases_under_investigation: number;
  // Cases being prepared for publication (state IN_REVIEW) — a subset of
  // cases_under_investigation. Optional so pre-deploy/cached payloads stay safe.
  cases_in_review?: number;
  cases_closed: number;
  // CIAA vs non-CIAA split, classified by the criminal "CR" court-case number.
  // Optional so older cached payloads (and pre-deploy responses) stay type-safe.
  cases_ciaa?: number;
  cases_non_ciaa?: number;
  // Total bigo (बिगो) — summed disputed/embezzled amount (NPR) across published
  // cases. Optional so older cached payloads (and pre-deploy responses) stay safe.
  total_bigo?: number;
  // Cross-source data-quality coverage (entities + judicial records). The
  // `nes`/`ngm` keys are the backend response field names (part of the JSON
  // contract). Optional so older cached payloads stay type-safe.
  nes?: EntityMetrics;
  ngm?: DataLakeMetrics;
  materials?: MaterialsMetrics;
  last_updated: string;
}

/** Entity coverage metrics surfaced by the data quality dashboard. */
export interface EntityMetrics {
  total: number;
  by_prefix: { prefix: string; count: number }[];
  by_type: { entity_type: string; count: number }[];
  // Persons grouped by governance/employment sector (classified server-side).
  // Sums to the Person total; optional for pre-deploy/older payloads.
  persons_by_sector?: { sector: string; count: number }[];
  counts: {
    with_identifier: number;
    with_provenance: number;
    with_bilingual_name: number;
  };
  completeness: {
    with_identifier: number;
    with_provenance: number;
    with_bilingual_name: number;
  };
}

/** Judicial-record coverage metrics surfaced by the data quality dashboard. */
export interface DataLakeMetrics {
  court_cases_total: number;
  courts_total: number;
  by_court_type: { court__court_type: string; count: number }[];
  // Court volume over time. by_year is the totals strip; by_court_type_year is
  // the (court level x year) heatmap source. Optional for pre-deploy payloads.
  // bs_year is a BIKRAM SAMBAT year, read off the court register itself (the API
  // derives its Gregorian dates from it, not the other way round) — BS 2081 spans
  // mid-April 2024 to mid-April 2025, so never render one as if it were AD.
  by_year?: { bs_year: number; count: number }[];
  by_court_type_year?: { court__court_type: string; bs_year: number; count: number }[];
  counts: {
    nes_resolved: number;
    with_registration_date: number;
    with_document_sources: number;
  };
  completeness: {
    nes_resolved: number;
    with_registration_date: number;
    with_document_sources: number;
  };
}

/** Materials (development-project / document dataset) coverage metrics. */
export interface MaterialsMetrics {
  total: number;
  /** Pages held across LISTED documents (sum of per-document page counts). */
  pages?: number;
  by_type: { material_type: string; count: number }[];
  by_source: { source: string; count: number }[];
  /** Source×type cross-tab: how many of each document type each source holds. */
  by_source_type: { source: string; material_type: string; count: number }[];
  /**
   * Source×KIND cross-tab — how many documents of each `dataset_bucket` each
   * source holds. The counterpart to the search scope of the same name, and the
   * only way to count a /materials shelf that is narrower than a source token
   * (every Auditor General document is `official_report`; 18 of 228 are annual
   * reports). Materials carrying no kind are excluded rather than grouped under
   * null, so these rows do NOT sum to `total`.
   *
   * Optional: an API deployed before this field simply omits it, and
   * `seriesCount` yields 0 for a kinded shelf rather than a wrong number.
   */
  by_dataset_bucket?: { source: string; dataset_bucket: string; count: number }[];
  counts: {
    with_description: number;
    with_url: number;
    with_date: number;
  };
  completeness: {
    with_description: number;
    with_url: number;
    with_date: number;
  };
}
