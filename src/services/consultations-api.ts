// Client for /api/consultations/ (JawafdehiAPI `consultations` app).
//
// Calls made as a member of the public go through `publicHttp`, carrying only the
// PUBLIC sign-in's token (services/public-oidc), passed in explicitly. They must not
// go through `http`: its interceptor would swap in the staff session's token, and
// the two sessions can be different accounts (see ./public-http). Moderation and
// export are staff calls and use `http`.
import { http } from "./http";
import { publicHttp } from "./public-http";
import type {
  CommentInput,
  CommentKind,
  CommentStatus,
  ConsultationComment,
  ConsultationDetail,
  ConsultationSummary,
  ModerationComment,
  RejectReason,
  SupportState,
  SupportSummary,
} from "@/types/consultation";

const BASE = "/api/consultations";
const enc = encodeURIComponent;

/** The browser's support token (lib/consultations/supporter): no sign-in, one thumbs-up per browser. */
const supporter = (token: string) => ({ headers: { "X-Supporter": token } });

const auth = (token?: string | null) => (token ? { headers: { Authorization: `Bearer ${token}` } } : {});

/** `section`: an anchor, or "_document" for whole-document comments; omit for all. */
export type CommentFilter = string | undefined;

export const consultationsApi = {
  async list(): Promise<ConsultationSummary[]> {
    const { data } = await http.get<{ results: ConsultationSummary[] }>(`${BASE}/`);
    return data.results;
  },

  async get(slug: string, token?: string | null): Promise<ConsultationDetail> {
    const { data } = await http.get<ConsultationDetail>(`${BASE}/${enc(slug)}/`, auth(token));
    return data;
  },

  /** `kind` omitted = comments on the draft (the API's default); "issue" = issues the public raised. */
  async comments(
    slug: string,
    section?: CommentFilter,
    token?: string | null,
    kind?: CommentKind,
  ): Promise<ConsultationComment[]> {
    const params = { ...(section ? { section } : {}), ...(kind ? { kind } : {}) };
    const { data } = await publicHttp.get<{ results: ConsultationComment[] }>(`${BASE}/${enc(slug)}/comments/`, {
      ...auth(token),
      params: Object.keys(params).length ? params : undefined,
    });
    return data.results;
  },

  /**
   * `token` null = signed out, accepted only while the consultation allows it.
   * `website` is the form's hidden honeypot field: empty from people.
   */
  async createComment(
    slug: string,
    input: CommentInput,
    token: string | null,
    website = "",
  ): Promise<ConsultationComment> {
    const { data } = await publicHttp.post<ConsultationComment>(
      `${BASE}/${enc(slug)}/comments/`,
      { ...input, website },
      auth(token),
    );
    return data;
  },

  async deleteComment(slug: string, id: number, token: string): Promise<void> {
    await publicHttp.delete(`${BASE}/${enc(slug)}/comments/${id}/`, auth(token));
  },

  // ── Thumbs-up on issues (no sign-in) ──
  async supports(slug: string, token: string): Promise<SupportSummary> {
    const { data } = await publicHttp.get<SupportSummary>(`${BASE}/${enc(slug)}/supports/`, supporter(token));
    return data;
  },

  async support(slug: string, target: string, token: string): Promise<SupportState> {
    const { data } = await publicHttp.post<SupportState>(`${BASE}/${enc(slug)}/supports/`, { target }, supporter(token));
    return data;
  },

  async unsupport(slug: string, target: string, token: string): Promise<SupportState> {
    const { data } = await publicHttp.delete<SupportState>(
      `${BASE}/${enc(slug)}/supports/${enc(target)}/`,
      supporter(token),
    );
    return data;
  },

  // ── Moderators (staff session via the shared interceptor) ──
  async moderationQueue(slug: string, status: CommentStatus): Promise<ModerationComment[]> {
    const { data } = await http.get<{ results: ModerationComment[] }>(`${BASE}/${enc(slug)}/moderation/`, {
      params: { status },
    });
    return data.results;
  },

  /** `problemCode`, issues only: the listed problem it matches ("NRN-12"), or "" for a new one. */
  async approve(slug: string, id: number, problemCode?: string): Promise<ModerationComment> {
    const url = `${BASE}/${enc(slug)}/comments/${id}/approve/`;
    const { data } =
      problemCode === undefined
        ? await http.post<ModerationComment>(url)
        : await http.post<ModerationComment>(url, { problem_code: problemCode });
    return data;
  },

  async reject(slug: string, id: number, reason: RejectReason): Promise<ModerationComment> {
    const { data } = await http.post<ModerationComment>(`${BASE}/${enc(slug)}/comments/${id}/reject/`, { reason });
    return data;
  },

  async setAllowSignedOutComments(slug: string, allow: boolean): Promise<boolean> {
    const { data } = await http.patch<{ allow_signed_out_comments: boolean }>(
      `${BASE}/${enc(slug)}/comment-settings/`,
      { allow_signed_out_comments: allow },
    );
    return data.allow_signed_out_comments;
  },

  /** Fetched (not linked) so the staff bearer goes with it. */
  async exportCsv(slug: string): Promise<Blob> {
    const { data } = await http.get<Blob>(`${BASE}/${enc(slug)}/export.csv`, {
      responseType: "blob",
    });
    return data;
  },
};
