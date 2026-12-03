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
  CommentStatus,
  ConsultationComment,
  ConsultationDetail,
  ConsultationSummary,
  ModerationComment,
  RejectReason,
} from "@/types/consultation";

const BASE = "/api/consultations";
const enc = encodeURIComponent;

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

  async comments(slug: string, section?: CommentFilter, token?: string | null): Promise<ConsultationComment[]> {
    const { data } = await publicHttp.get<{ results: ConsultationComment[] }>(`${BASE}/${enc(slug)}/comments/`, {
      ...auth(token),
      params: section ? { section } : undefined,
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

  // ── Moderators (staff session via the shared interceptor) ──
  async moderationQueue(slug: string, status: CommentStatus): Promise<ModerationComment[]> {
    const { data } = await http.get<{ results: ModerationComment[] }>(`${BASE}/${enc(slug)}/moderation/`, {
      params: { status },
    });
    return data.results;
  },

  async approve(slug: string, id: number): Promise<ModerationComment> {
    const { data } = await http.post<ModerationComment>(`${BASE}/${enc(slug)}/comments/${id}/approve/`);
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
