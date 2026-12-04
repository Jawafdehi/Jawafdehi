import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("./http", () => ({ http }));
// Public calls must not go through `http` (its staff interceptor would swap the token).
const publicHttp = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("./public-http", () => ({ publicHttp }));

import { consultationsApi } from "./consultations-api";
import type { CommentInput } from "@/types/consultation";

const input: CommentInput = {
  section: "3.10.17ga",
  display_name: "सीता गुरुङ",
  anonymous: false,
  country: "JP",
  suggestion: "राम्रो प्रावधान",
  justification: "",
  consent_forward: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  http.get.mockResolvedValue({ data: { results: [] } });
  http.post.mockResolvedValue({ data: { id: 1 } });
  http.delete.mockResolvedValue({ data: null });
  publicHttp.get.mockResolvedValue({ data: { results: [] } });
  publicHttp.post.mockResolvedValue({ data: { id: 1 } });
  publicHttp.delete.mockResolvedValue({ data: null });
});

describe("consultationsApi", () => {
  it("lists consultations from the results envelope", async () => {
    http.get.mockResolvedValueOnce({ data: { results: [{ slug: "a" }] } });
    await expect(consultationsApi.list()).resolves.toEqual([{ slug: "a" }]);
    expect(http.get).toHaveBeenCalledWith("/api/consultations/");
  });

  it("fetches comments for a section, sending the public token when given", async () => {
    await consultationsApi.comments("mofa-nrn", "3.2.5", "tok");
    expect(publicHttp.get).toHaveBeenCalledWith("/api/consultations/mofa-nrn/comments/", {
      headers: { Authorization: "Bearer tok" },
      params: { section: "3.2.5" },
    });
  });

  it("sends no auth header and no filter when anonymous and unfiltered", async () => {
    await consultationsApi.comments("mofa-nrn");
    expect(publicHttp.get).toHaveBeenCalledWith("/api/consultations/mofa-nrn/comments/", {
      params: undefined,
    });
  });

  it("posts a comment with the public bearer", async () => {
    await consultationsApi.createComment("mofa-nrn", input, "tok");
    expect(publicHttp.post).toHaveBeenCalledWith(
      "/api/consultations/mofa-nrn/comments/",
      { ...input, website: "" },
      { headers: { Authorization: "Bearer tok" } },
    );
  });

  it("posts a signed-out comment with no Authorization header", async () => {
    await consultationsApi.createComment("mofa-nrn", input, null);
    expect(publicHttp.post).toHaveBeenCalledWith(
      "/api/consultations/mofa-nrn/comments/",
      { ...input, website: "" },
      {},
    );
  });

  it("switches signed-out comments with the staff session", async () => {
    http.patch.mockResolvedValue({ data: { allow_signed_out_comments: true } });
    await expect(consultationsApi.setAllowSignedOutComments("mofa-nrn", true)).resolves.toBe(true);
    expect(http.patch).toHaveBeenCalledWith("/api/consultations/mofa-nrn/comment-settings/", {
      allow_signed_out_comments: true,
    });
  });

  it("deletes the author's own comment by id", async () => {
    await consultationsApi.deleteComment("mofa-nrn", 7, "tok");
    expect(publicHttp.delete).toHaveBeenCalledWith("/api/consultations/mofa-nrn/comments/7/", {
      headers: { Authorization: "Bearer tok" },
    });
  });

  it("never sends a public call through the staff client (its interceptor swaps tokens)", async () => {
    await consultationsApi.comments("mofa-nrn", undefined, "tok");
    await consultationsApi.createComment("mofa-nrn", input, "tok");
    await consultationsApi.deleteComment("mofa-nrn", 7, "tok");
    expect(http.get).not.toHaveBeenCalled();
    expect(http.post).not.toHaveBeenCalled();
    expect(http.delete).not.toHaveBeenCalled();
  });

  it("escapes the slug in the path", async () => {
    await consultationsApi.get("a/b");
    expect(http.get).toHaveBeenCalledWith("/api/consultations/a%2Fb/", {});
  });

  it("asks for issues by kind, and matches an issue to a listed problem on approve", async () => {
    await consultationsApi.comments("s", undefined, null, "issue");
    expect(publicHttp.get).toHaveBeenLastCalledWith("/api/consultations/s/comments/", { params: { kind: "issue" } });
    await consultationsApi.approve("s", 4, "NRN-12");
    expect(http.post).toHaveBeenLastCalledWith("/api/consultations/s/comments/4/approve/", { problem_code: "NRN-12" });
    await consultationsApi.approve("s", 5, "");
    expect(http.post).toHaveBeenLastCalledWith("/api/consultations/s/comments/5/approve/", { problem_code: "" });
  });

  it("approves, rejects with a reason, reads the queue and exports", async () => {
    await consultationsApi.approve("s", 3);
    expect(http.post).toHaveBeenLastCalledWith("/api/consultations/s/comments/3/approve/");
    await consultationsApi.reject("s", 4, "spam");
    expect(http.post).toHaveBeenLastCalledWith("/api/consultations/s/comments/4/reject/", {
      reason: "spam",
    });
    await consultationsApi.moderationQueue("s", "pending");
    expect(http.get).toHaveBeenLastCalledWith("/api/consultations/s/moderation/", {
      params: { status: "pending" },
    });
    await consultationsApi.exportCsv("s");
    expect(http.get).toHaveBeenLastCalledWith("/api/consultations/s/export.csv", {
      responseType: "blob",
    });
  });
});
