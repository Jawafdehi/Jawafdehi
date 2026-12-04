import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { stats } from "@/lib/source-documents.fixtures";

const getSourceDocumentStats = vi.hoisted(() => vi.fn());

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en" },
    t: (key: string, values?: Record<string, unknown>) =>
      values && typeof values === "object" ? `${key} ${JSON.stringify(values)}` : key,
  }),
}));
vi.mock("@/services/jds-api", () => ({ getSourceDocumentStats: () => getSourceDocumentStats() }));

import { SourceDocuments } from "@/components/data-quality/SourceDocuments";

function renderSection() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SourceDocuments />
    </QueryClientProvider>,
  );
}

/** The step card (an <li>) whose label is the given key. */
const step = (key: string) => screen.getByText(new RegExp(`^dataQuality\\.sourceDocs\\.access\\.${key}$`)).closest("li")!;

describe("SourceDocuments", () => {
  it("renders nothing when the API has no snapshot (older API, 503, bad shape)", async () => {
    getSourceDocumentStats.mockResolvedValue(null);
    const { container } = renderSection();
    await new Promise((r) => setTimeout(r, 0));
    expect(container.innerHTML).toBe("");
  });

  it("opens on published-case sources with the four reader figures", async () => {
    getSourceDocumentStats.mockResolvedValue(stats());
    renderSection();

    expect(await screen.findByRole("heading", { name: "dataQuality.sourceDocs.heading" })).toBeTruthy();
    expect(screen.getByText("dataQuality.sourceDocs.intro")).toBeTruthy();
    expect(screen.getByText("dataQuality.sourceDocs.introOurs")).toBeTruthy();
    expect(screen.getByText(/dataQuality.sourceDocs.asOf/).textContent).toContain("29 November 2026");

    const published = screen.getByRole("button", { name: /scope.published_cases/ });
    expect(published.getAttribute("aria-pressed")).toBe("true");
    expect(published.textContent).toContain("(5,681)");

    expect(step("total.published_cases").textContent).toContain("5,681");
    const withFile = step("withFile");
    expect(withFile.textContent).toContain("5,678");
    expect(withFile.textContent).toContain('"pct":"99.9%"');
    expect(withFile.textContent).toContain('"n":"3"');
    const pub = step("public");
    expect(pub.textContent).toContain("5,548");
    expect(pub.textContent).toContain('"pct":"97.7%"');
    expect(pub.textContent).toContain('publicRedacted {"n":"3,201"}');
    expect(pub.textContent).toContain('publicPublisher {"n":"2,347"}');
    // None of ours is public unredacted, so that line isn't drawn.
    expect(screen.queryByText(/access.publicNotYet/)).toBeNull();
    const priv = step("private");
    expect(priv.textContent).toContain("130");
    expect(priv.textContent).toContain('"pct":"2.2%"');

    expect(screen.getByRole("img").getAttribute("aria-label")).toContain(
      '{"public":"5,548","private":"130","withFile":"5,678"}',
    );
  });

  it("switches to the whole archive, where every level adds up", async () => {
    getSourceDocumentStats.mockResolvedValue(stats());
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: /scope.archive/ }));
    expect(screen.getByRole("button", { name: /scope.archive/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText(/scope.publishedNote/)).toBeNull();

    expect(step("total.archive").textContent).toContain("3,78,900");
    expect(step("withFile").textContent).toContain("1,60,396");
    expect(step("withFile").textContent).toContain('"n":"2,18,504"');
    expect(step("public").textContent).toContain("28,274");
    expect(step("private").textContent).toContain("1,32,122");
    // One copy of ours is public but not redacted: named, so the public total adds up.
    expect(screen.getByText(/access.publicNotYet/).textContent).toContain('"n":"1"');
  });

  it("shows no pipeline states and explains redaction, private files and publisher links", async () => {
    getSourceDocumentStats.mockResolvedValue(stats());
    const { container } = renderSection();
    expect(await screen.findByText("dataQuality.sourceDocs.explain.redacted")).toBeTruthy();
    expect(screen.getByText("dataQuality.sourceDocs.explain.private")).toBeTruthy();
    expect(screen.getByText("dataQuality.sourceDocs.explain.publisher")).toBeTruthy();
    expect(container.textContent).not.toMatch(/withheldReason|redactedBy|transcript|kind\.pdf_ocr|text\.summary/);
  });
});
