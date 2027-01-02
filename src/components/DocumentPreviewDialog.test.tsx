// SPDX-License-Identifier: Hippocratic-3.0
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { DocumentPreviewViewer } from "@/components/DocumentPreviewDialog";
import { DocumentsLeftNote } from "@/components/DocumentsLeft";
import DocumentPreviewPage from "@/pages/DocumentPreviewPage";
import { getDocumentViewerUrl } from "@/utils/document-preview-url";

vi.mock("react-i18next", () => {
  const translation = { t: (key: string, o?: { host?: string }) => (o?.host ? `${key}:${o.host}` : key), i18n: { language: "en" } };
  return { useTranslation: () => translation };
});
vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
// pdf.js needs a real browser; what matters here is the file it is given.
vi.mock("@/components/PdfDocumentPreview", () => ({
  PdfDocumentPreview: ({ pdfFile, pdfError }: { pdfFile: Blob | null; pdfError: boolean }) => (
    <p>{pdfError ? "pdf failed" : pdfFile ? "pdf body" : "pdf loading"}</p>
  ),
}));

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
const LIMIT = (which: string) => ({ "X-Visitor-Limit": which, "X-Visitor-Limit-Documents": "5", "Retry-After": "7200" });
const CHECK = { "cf-mitigated": "challenge" };
const viewer = (type: "markdown" | "pdf") => getDocumentViewerUrl({ title: "Report", type, url: `${FILE}.${type}` });
const view = (type: "markdown" | "pdf", sourceUrl?: string) =>
  render(<DocumentPreviewViewer document={{ title: "Report", type, url: `${FILE}.${type}`, sourceUrl }} />);

describe("a refused document", () => {
  it.each(["markdown", "pdf"] as const)("says documents are closed and links the publisher (%s)", async (type) => {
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
    answer(403, CHECK);
    view(type, "https://www.ppmo.gov.np/content/1/");

    const link = await screen.findByRole("link", { name: "documentPreview.checkButton" });
    const to = new URL(link.getAttribute("href")!, "https://jawafdehi.org");
    expect(to.pathname).toBe("/document-preview");
    expect(Object.fromEntries(to.searchParams)).toEqual({ view: "1", title: "Report", type, url: `${FILE}.${type}` });
    expect(screen.queryByText("documentPreview.closedTitle")).toBeNull();
  });
});

describe("a document over a limit", () => {
  it.each([
    ["documents", "documentPreview.documentsTitle", "/sign-in"],
    ["pages", "documentPreview.checkTitle", "/human-check"],
    ["address", "documentPreview.addressTitle", "/sign-in"],
    ["sign-in", "documentPreview.accountTitle", "/sign-in"],
    ["no-token", "documentPreview.noTokenTitle", "mailto:inquiry@jawafdehi.org"],
    ["signed-in", "documentPreview.stopHours", "mailto:inquiry@jawafdehi.org"],
  ])("shows the right screen for %s, in both viewers", async (which, text, href) => {
    answer(429, LIMIT(which));
    for (const type of ["markdown", "pdf"] as const) {
      const { unmount } = view(type);
      const notice = (await screen.findByRole("alert")).textContent;
      expect(notice).toContain(text);
      // Needing an account is no limit.
      expect(notice?.includes("documentPreview.why")).toBe(!["sign-in", "no-token"].includes(which));
      const link = screen.getByRole("link").getAttribute("href")!;
      expect(link.split("?")[0]).toBe(href);
      // Back to this document, not to the page behind the dialog.
      if (href.startsWith("/")) expect(new URL(link, "https://x").searchParams.get("next")).toBe(viewer(type));
      unmount();
    }
  });
});

it("offers the site's own check when it comes before the first document", async () => {
  answer(403, { "X-Visitor-Limit": "pages" });
  view("markdown");
  expect((await screen.findByRole("link")).getAttribute("href")).toBe(`/human-check?next=${encodeURIComponent(viewer("markdown"))}`);
});

describe("how many documents are left", () => {
  const LEFT = (left: string, signedIn = false) => ({ "X-Documents-Left": left, "X-Documents-Limit": "5", ...(signedIn && { "X-Documents-Signed-In": "1" }) });

  it.each([
    ["3", false, "documentPreview.left"],
    ["0", false, "documentPreview.leftLast"],
    ["12", true, "documentPreview.leftPdfs"],
  ])("shows it above the open document (%s, signed in: %s)", async (left, signedIn, text) => {
    answer(200, LEFT(left, signedIn));
    for (const type of ["markdown", "pdf"] as const) {
      const { unmount } = view(type);
      const bar = await screen.findByRole("status");
      expect(bar.querySelector("span")!.textContent).toBe(text);
      expect(bar.querySelector("a")?.getAttribute("href")).toBe(signedIn ? undefined : `/sign-in?next=${encodeURIComponent(viewer(type))}`);
      unmount();
    }
  });

  it("fetches a PDF once, and shows no line where nothing is counted", async () => {
    answer(200);
    view("pdf");
    expect(await screen.findByText("pdf body")).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says a PDF failed when it is broken, not refused", async () => {
    answer(500);
    view("pdf");
    expect(await screen.findByText("pdf failed")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tells a signed-out reader on the record page, and stays silent otherwise", async () => {
    answer(200, LEFT("4"));
    const { unmount } = render(<DocumentsLeftNote />);
    expect((await screen.findByText(/leftNote/)).querySelector("a")!.getAttribute("href")).toBe("/sign-in?next=%2F");
    unmount();
    answer(404, LEFT("4"));
    const { container } = render(<DocumentsLeftNote />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});

describe("a document opened by its record", () => {
  it.each([
    ["type=pdf&title=Report&material=laws%2F1", "/document-preview?material=laws%2F1"],
    ["type=file&material=laws%2F1", "/document-preview?material=laws%2F1&download=1"],
  ])("asks for the record (%s)", async (query, asked) => {
    answer(403);
    render(
      <MemoryRouter initialEntries={[`/document-viewer?${query}`]}>
        <DocumentPreviewPage />
      </MemoryRouter>,
    );
    expect((await screen.findByRole("alert")).textContent).toContain("documentPreview.closedTitle");
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toContain(asked);
  });
});

describe("a plain file link", () => {
  const DOOR = `/document-preview?${new URLSearchParams({ url: `${FILE}.docx`, download: "1" })}`;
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

  it("offers the check on our own address, not the closed file host", async () => {
    answer(403, CHECK);
    const replace = open(`${FILE}.docx`);
    const link = await screen.findByRole("link", { name: "documentPreview.checkButton" });
    expect(link.getAttribute("href")).toBe(DOOR);
    expect(replace).not.toHaveBeenCalled();
  });

  it("goes on to the file when it is open", async () => {
    answer(200);
    const replace = open(`${FILE}.docx`);
    await waitFor(() => expect(replace).toHaveBeenCalledWith(DOOR));
    // The browser downloads it and stays here: a link, not an endless "loading".
    expect(screen.getByRole("link").getAttribute("href")).toBe(DOOR);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("never follows a link to another site", async () => {
    answer(200);
    const replace = open("https://evil.example/x.docx");
    expect(await screen.findByText("documentPreview.unavailableTitle")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });
});
