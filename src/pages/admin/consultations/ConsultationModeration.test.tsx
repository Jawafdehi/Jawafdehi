import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";

vi.mock("react-i18next", () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t, i18n: { language: "en" } }) };
});

// The page registers its strings on import; the mocked i18n above has no store.
vi.mock("@/i18n/lazy/consultations", () => ({}));

const auth = vi.hoisted(() => ({ isModerator: true }));
vi.mock("@/context/CaseworkAuthContext", () => ({ useCaseworkAuth: () => auth }));

// Radix Switch measures itself; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const api = vi.hoisted(() => ({
  get: vi.fn(),
  setAllowSignedOutComments: vi.fn(),
  moderationQueue: vi.fn(),
  approve: vi.fn(),
  reject: vi.fn(),
  exportCsv: vi.fn(),
}));
vi.mock("@/services/consultations-api", () => ({ consultationsApi: api }));

import ConsultationModeration from "./ConsultationModeration";
import type { ModerationComment } from "@/types/consultation";

const comment = (id: number, extra: Partial<ModerationComment> = {}): ModerationComment => ({
  id,
  section: "3.9",
  display_name: "हरि शर्मा",
  anonymous: false,
  country: "AU",
  suggestion: `suggestion ${id}`,
  justification: "",
  status: "pending",
  created_at: "2026-12-03T10:00:00Z",
  mine: false,
  consent_forward: true,
  reject_reason: "",
  moderated_at: null,
  updated_at: "2026-12-03T10:00:00Z",
  ...extra,
});

function renderPage(slug = "mofa-nrn") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/admin/consultations/${slug}/moderation`]}>
        <Routes>
          <Route path="/admin/consultations/:slug/moderation" element={<ConsultationModeration />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.isModerator = true;
  api.moderationQueue.mockResolvedValue([comment(1)]);
  api.get.mockResolvedValue({ slug: "mofa-nrn", allow_signed_out_comments: false });
  api.setAllowSignedOutComments.mockResolvedValue(true);
  api.approve.mockResolvedValue(comment(1, { status: "approved" }));
  api.reject.mockResolvedValue(comment(1, { status: "rejected", reject_reason: "spam" }));
});

describe("ConsultationModeration", () => {
  it("switches signed-out comments on, then shows the saved state", async () => {
    renderPage();
    const toggle = await screen.findByRole("switch", { name: "consultations.admin.signedOutSwitch" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    api.get.mockResolvedValue({ slug: "mofa-nrn", allow_signed_out_comments: true });
    fireEvent.click(toggle);
    await waitFor(() => expect(api.setAllowSignedOutComments).toHaveBeenCalledWith("mofa-nrn", true));
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "consultations.admin.signedOutSwitch" }).getAttribute("aria-checked")).toBe(
        "true",
      ),
    );
  });

  it("links the slug to the public page on nrn.jawafdehi.org", async () => {
    renderPage("mofa-nrn-amendment-2083");
    const link = await screen.findByRole("link", { name: "mofa-nrn-amendment-2083" });
    expect(link.getAttribute("href")).toBe("https://nrn.jawafdehi.org/consultations/mofa-nrn-amendment-2083/");
  });

  it("loads the pending queue for the slug", async () => {
    renderPage();
    expect(await screen.findByText("suggestion 1")).toBeTruthy();
    expect(api.moderationQueue).toHaveBeenCalledWith("mofa-nrn", "pending");
  });

  it("shows an issue's title and approves it as the same as a listed problem", async () => {
    api.moderationQueue.mockResolvedValue([
      comment(7, { kind: "issue", section: null, title: "सहकारीमा खाता खोल्न पाइँदैन", category: "G-02", problem_code: "" }),
    ]);
    renderPage("mofa-nrn-amendment-2083");
    expect(await screen.findByText("सहकारीमा खाता खोल्न पाइँदैन")).toBeTruthy();
    expect(screen.getByText("consultations.admin.issueTag")).toBeTruthy();
    const select = await screen.findByRole("combobox", { name: /consultations.admin.sameAs/ });
    await waitFor(() => expect(select.querySelectorAll("option").length).toBe(59));
    fireEvent.change(select, { target: { value: "NRN-05" } });
    fireEvent.click(screen.getByRole("button", { name: "consultations.admin.approve" }));
    await waitFor(() => expect(api.approve).toHaveBeenCalledWith("mofa-nrn-amendment-2083", 7, "NRN-05"));
  });

  it("approves a comment and refreshes the queue", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "consultations.admin.approve" }));
    await waitFor(() => expect(api.approve).toHaveBeenCalledWith("mofa-nrn", 1));
    await waitFor(() => expect(api.moderationQueue).toHaveBeenCalledTimes(2));
  });

  it("rejects with the chosen reason", async () => {
    renderPage();
    const select = await screen.findByLabelText("consultations.admin.reject");
    fireEvent.change(select, { target: { value: "spam" } });
    await waitFor(() => expect(api.reject).toHaveBeenCalledWith("mofa-nrn", 1, "spam"));
  });

  it("explains a 409 as someone else having moderated it", async () => {
    api.approve.mockRejectedValueOnce(
      Object.assign(new Error("conflict"), {
        isAxiosError: true,
        response: { status: 409 },
      }),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "consultations.admin.approve" }));
    expect(await screen.findByText("consultations.admin.conflict")).toBeTruthy();
  });

  it("shows nothing actionable to a non-moderator and does not fetch", async () => {
    auth.isModerator = false;
    renderPage();
    expect(screen.getByText("403")).toBeTruthy();
    expect(api.moderationQueue).not.toHaveBeenCalled();
  });

  // pr-agent on #576: a failed load must not look like an empty queue.
  it("says the queue failed to load instead of showing it as empty", async () => {
    api.moderationQueue.mockRejectedValue(new Error("403"));
    renderPage();
    expect(await screen.findByText("consultations.admin.queueFailed")).toBeTruthy();
    expect(screen.queryByText("consultations.admin.empty")).toBeNull();
  });
});
