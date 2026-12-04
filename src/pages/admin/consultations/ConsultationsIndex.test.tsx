import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

vi.mock("react-i18next", () => {
  const t = (key: string, opts?: { count?: number }) =>
    opts?.count !== undefined ? `${key}:${opts.count}` : key;
  return { useTranslation: () => ({ t, i18n: { language: "en" } }) };
});
vi.mock("@/i18n/lazy/consultations", () => ({}));

const auth = vi.hoisted(() => ({ isModerator: true }));
vi.mock("@/context/CaseworkAuthContext", () => ({ useCaseworkAuth: () => auth }));

const api = vi.hoisted(() => ({ list: vi.fn(), moderationQueue: vi.fn() }));
vi.mock("@/services/consultations-api", () => ({ consultationsApi: api }));

import ConsultationsIndex from "./ConsultationsIndex";

const summary = {
  slug: "mofa-nrn-amendment-2083",
  title_ne: "गैरआवासीय नेपाली सम्बन्धी केही नेपाल ऐनलाई संशोधन गर्न बनेको विधेयक",
  title_en: "Bill to amend some Nepal Acts relating to Non-Resident Nepalis",
  issuer_ne: "परराष्ट्र मन्त्रालय",
  issuer_en: "Ministry of Foreign Affairs",
  notice_date_bs: "2083-08-10",
  deadline: "2026-12-20",
  deadline_bs: "2083-09-05",
  status: "open" as const,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ConsultationsIndex />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.isModerator = true;
  api.list.mockResolvedValue([summary]);
  api.moderationQueue.mockResolvedValue([{ id: 1 }, { id: 2 }]);
});

describe("ConsultationsIndex", () => {
  it("links each consultation to its moderation queue with the pending count", async () => {
    renderPage();
    const title = await screen.findByText(summary.title_en);
    expect(title.closest("a")?.getAttribute("href")).toBe(
      "/admin/consultations/mofa-nrn-amendment-2083/moderation",
    );
    expect(await screen.findByText("consultations.admin.pendingCount:2")).toBeTruthy();
    expect(api.moderationQueue).toHaveBeenCalledWith("mofa-nrn-amendment-2083", "pending");
  });

  it("asks nothing of the API for non-moderators", () => {
    auth.isModerator = false;
    renderPage();
    expect(screen.getByText("403")).toBeTruthy();
    expect(api.list).not.toHaveBeenCalled();
  });
});
