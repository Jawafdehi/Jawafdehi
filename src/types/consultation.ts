// Public consultation on draft laws. Mirrors JawafdehiAPI `consultations`
// (serializers.py). Spec: jawafdehi-meta docs/2026-12-03-public-consultation/.

export type ConsultationStatus = "draft" | "open" | "closed";
export type CommentStatus = "pending" | "approved" | "rejected";
export type RejectReason = "spam" | "abuse" | "off_topic" | "personal_info" | "duplicate";

/** A comment on the draft, or an issue the public faces (R13). */
export type CommentKind = "comment" | "issue";
/** Which kind of person an issue affects. */
export type IssueAffected = "citizen_abroad" | "nrn_citizen" | "nrn_card" | "other";
export const ISSUE_AFFECTED: readonly IssueAffected[] = ["citizen_abroad", "nrn_citizen", "nrn_card", "other"];

export const REJECT_REASONS: readonly RejectReason[] = ["spam", "abuse", "off_topic", "personal_info", "duplicate"];

export interface ConsultationSummary {
  slug: string;
  title_ne: string;
  title_en: string;
  issuer_ne: string;
  issuer_en: string;
  notice_date_bs: string;
  deadline: string; // YYYY-MM-DD (AD)
  deadline_bs: string;
  status: ConsultationStatus;
}

export interface ConsultationSection {
  anchor: string;
  parent: string | null;
  number: string;
  ref: string;
  /** As printed in the draft. */
  heading: string;
  /** OUR navigation label, not the draft's text. Must be shown as editorial. */
  topic: string;
  body_md: string;
  page_no: number;
  comment_count: number;
}

export interface ConsultationDetail extends ConsultationSummary {
  summary_ne: string;
  summary_en: string;
  official_submit_to: string;
  official_notice_url: string;
  material_iri: string;
  original_pdf_url: string;
  sections: ConsultationSection[];
  document_comment_count: number;
  /** Temporary: comments accepted without signing in (moderator switch). Absent on older APIs. */
  allow_signed_out_comments?: boolean;
  /** Approved public issues. Absent on older APIs. */
  issue_count?: number;
  /** Approved public issues per listed problem code; "" = matches none. */
  issue_counts?: Record<string, number>;
}

export interface ConsultationComment {
  id: number;
  /** Absent on older APIs: a comment. */
  kind?: CommentKind;
  section: string | null;
  /** Issues: the problem in one line. */
  title?: string;
  /** Issues: an analysis category code ("G-03") or "other". */
  category?: string;
  affected?: IssueAffected | "";
  /** Issues: the listed problem a moderator matched it to ("NRN-12"); "" = none. */
  problem_code?: string;
  /** null when anonymous (public view). */
  display_name: string | null;
  anonymous: boolean;
  country: string;
  suggestion: string;
  justification: string;
  status: CommentStatus;
  created_at: string;
  mine: boolean;
}

export interface ModerationComment extends Omit<ConsultationComment, "display_name"> {
  display_name: string;
  consent_forward: boolean;
  reject_reason: RejectReason | "";
  moderated_at: string | null;
  updated_at: string;
}

export interface CommentInput {
  /** Omitted = a comment. For an issue, `suggestion` is what happens, `justification` what should change. */
  kind?: CommentKind;
  title?: string;
  category?: string;
  affected?: IssueAffected | "";
  section: string | null;
  display_name: string;
  anonymous: boolean;
  country: string;
  suggestion: string;
  justification: string;
  consent_forward: boolean;
}
