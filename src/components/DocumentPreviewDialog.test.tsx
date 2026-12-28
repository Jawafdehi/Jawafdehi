// SPDX-License-Identifier: Hippocratic-3.0
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { DocumentPreviewViewer } from "@/components/DocumentPreviewDialog";
import DocumentPreviewPage from "@/pages/DocumentPreviewPage";

vi.mock("react-i18next", () => {
  const translation = { t: (key: string, o?: { host?: string }) => (o?.host ? `${key}:${o.host}` : key), i18n: { language: "en" } };
  return { useTranslation: () => translation };
});
vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
// pdf.js needs a real browser; what matters here is the error it reports.
let pdfStatus = 403;
vi.mock("@/components/PdfDocumentPreview", async () => {
  const { useEffect } = await import("react");
  return {
    PdfDocumentPreview: ({ onRefused }: { onRefused: () => void }) => {
      useEffect(() => {
        if (pdfStatus === 403) onRefused();
      }, [onRefused]);
      return <p>pdf body</p>;
    },
  };
});

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(() => vi.unstubAllGlobals());

const FILE = "https://s3.jawafdehi.org/case_uploads/report";
const answer = (status: number, headers: Record<string, string> = {}) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(status === 200 ? "# Text body" : "", { status, headers })));
const CHECK = { "cf-mitigated": "challenge" };
const view = (type: "markdown" | "pdf", sourceUrl?: string) =>
  render(<DocumentPreviewViewer document={{ title: "Report", type, url: `${FILE}.${type}`, sourceUrl }} />);

describe("a refused document", () => {
  it.each(["markdown", "pdf"] as const)("says documents are closed and links the publisher (%s)", async (type) => {
    pdfStatus = 403;
    answer(403);
    view(type, "https://www.ppmo.gov.np/content/1/");

    expect((await screen.findByRole("alert")).textContent).toContain("documentPreview.closedTitle");
    expect(screen.getByRole("link").getAttribute("href")).toBe("https://www.ppmo.gov.np/content/1/");
    expect(screen.getByRole("link").textContent).toContain("ppmo.gov.np");
    // Nothing left on screen that can only fail.
    expect(screen.queryByText("documentPreview.download")).toBeNull();
    expect(screen.queryByLabelText("documentPreview.currentPage")).toBeNull();
  });

  it("keeps the ordinary error for a file that is broken, not closed", async () => {
    answer(500);
    view("markdown");
    expect(await screen.findByText("documentPreview.markdownError")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a document behind the human check", () => {
  it.each(["markdown", "pdf"] as const)("offers the check as a full page that comes back to this document (%s)", async (type) => {
    pdfStatus = 403;
    answer(403, CHECK);
    view(type, "https://www.ppmo.gov.np/content/1/");

    const link = await screen.findByRole("link", { name: "documentPreview.checkButton" });
    const to = new URL(link.getAttribute("href")!, "https://jawafdehi.org");
    expect(to.pathname).toBe("/document-preview");
    expect(Object.fromEntries(to.searchParams)).toEqual({ view: "1", title: "Report", type, url: `${FILE}.${type}` });
    expect(screen.queryByText("documentPreview.closedTitle")).toBeNull();
  });
});

describe("a plain file link", () => {
  const open = (url: string) => {
    const replace = vi.fn();
    vi.stubGlobal("location", { ...window.location, replace });
    render(
      <MemoryRouter initialEntries={[`/document-viewer?${new URLSearchParams({ type: "file", url })}`]}>
        <DocumentPreviewPage />
      </MemoryRouter>,
    );
    return replace;
  };

  it("says documents are closed", async () => {
    answer(403);
    const replace = open(`${FILE}.docx`);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it("offers the check, which the file host shows itself", async () => {
    answer(403, CHECK);
    const replace = open(`${FILE}.docx`);
    const link = await screen.findByRole("link", { name: "documentPreview.checkButton" });
    expect(link.getAttribute("href")).toBe(`${FILE}.docx`);
    expect(replace).not.toHaveBeenCalled();
  });

  it("goes on to the file when it is open", async () => {
    answer(200);
    const replace = open(`${FILE}.docx`);
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`${FILE}.docx`));
    // The browser downloads it and stays here: a link, not an endless "loading".
    expect(screen.getByRole("link").getAttribute("href")).toBe(`${FILE}.docx`);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("never follows a link to another site", async () => {
    answer(200);
    const replace = open("https://evil.example/x.docx");
    expect(await screen.findByText("documentPreview.unavailableTitle")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });
});
