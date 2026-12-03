// Client for /api/consultations/ (JawafdehiAPI `consultations` app).
//
// Writes by the public carry the PUBLIC sign-in's token (services/public-oidc),
// passed in explicitly: the shared interceptor in ./http only knows the staff
// session. When a staff session exists the interceptor's bearer wins, which is the
// same person, so either token is fine for the API.
import { http } from "./http";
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
    const { data } = await http.get<{ results: ConsultationComment[] }>(`${BASE}/${enc(slug)}/comments/`, {
      ...auth(token),
      params: section ? { section } : undefined,
    });
    return data.results;
  },

  async createComment(slug: string, input: CommentInput, token: string): Promise<ConsultationComment> {
    const { data } = await http.post<ConsultationComment>(`${BASE}/${enc(slug)}/comments/`, input, auth(token));
    return data;
  },

  async deleteComment(slug: string, id: number, token: string): Promise<void> {
    await http.delete(`${BASE}/${enc(slug)}/comments/${id}/`, auth(token));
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

  /** Fetched (not linked) so the staff bearer goes with it. */
  async exportCsv(slug: string): Promise<Blob> {
    const { data } = await http.get<Blob>(`${BASE}/${enc(slug)}/export.csv`, {
      responseType: "blob",
    });
    return data;
  },
};
