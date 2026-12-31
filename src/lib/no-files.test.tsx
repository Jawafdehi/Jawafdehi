// SPDX-License-Identifier: LicenseRef-Hippocratic-3.0
// Every check runs for both builds: without files, and the ordinary one, which must not change.
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const lang = vi.hoisted(() => ({ language: "en" }));
vi.mock("i18next", () => ({ default: lang }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: lang }),
}));
vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/PdfDocumentPreview", () => ({ PdfDocumentPreview: () => <p>pdf</p> }));

const PDF = "https://s3.jawafdehi.org/case_uploads/report.pdf";
const PHOTO = "https://s3.jawafdehi.org/case_uploads/photo.webp";
const CMS_FILE = "https://api.jawafdehi.org/documents/1/report.docx";
const PUBLISHER = "https://www.ppmo.gov.np/content/1/";
const FILE_TEXT = "This file is not available here";
const PHOTO_TEXT = "This photo is not available here";
const linkTo = (url: string) => `/document-viewer?${new URLSearchParams({ type: "file", url })}`;
const hrefs = () => [...document.querySelectorAll("a")].map((a) => a.getAttribute("href"));

beforeAll(() => {
  // Each test loads the modules anew, which is slow on a busy machine.
  vi.setConfig({ testTimeout: 30_000 });
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
beforeEach(() => {
  lang.language = "en";
  vi.stubGlobal("fetch", vi.fn(async () => new Response("# Text")));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe.each([true, false])("a build without files: %s", (on) => {
  beforeEach(() => vi.stubEnv("VITE_NO_FILES", on ? "true" : ""));

  it("knows our files by host name, and nobody else's", async () => {
    const { isMissingFile } = await import("@/utils/document-preview-url");
    for (const url of [PDF, PHOTO, CMS_FILE, "https://ngm-store.jawafdehi.org/a.pdf", "https://private-originals.jawafdehi.org/a.pdf"])
      expect(isMissingFile(url)).toBe(on);
    for (const url of [PUBLISHER, `https://example.org/?u=${PDF}`, "https://s3.jawafdehi.org.example.org/a.pdf", "/assets/logo.svg", "https://api.jawafdehi.org/api/cases/", "", null])
      expect(isMissingFile(url)).toBe(false);
  });

  it("the viewer", async () => {
    const { DocumentPreviewViewer } = await import("@/components/DocumentPreviewDialog");
    render(<DocumentPreviewViewer document={{ title: "Report", type: "markdown", url: PDF, sourceUrl: PUBLISHER }} />);
    if (on) {
      expect(screen.getByRole("alert").textContent).toContain(FILE_TEXT);
      expect(hrefs()).toEqual([PUBLISHER]);
      expect(fetch).not.toHaveBeenCalled();
    } else {
      expect(await screen.findByText("Text")).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(hrefs()).toHaveLength(2);
      expect(hrefs()[1]).toContain("download=1");
    }
  });

  it("the page behind a file link", async () => {
    const { default: Page } = await import("@/pages/DocumentPreviewPage");
    render(<MemoryRouter initialEntries={[linkTo(CMS_FILE)]}><Page /></MemoryRouter>);
    expect(screen.queryByText(FILE_TEXT) !== null).toBe(on);
    expect(screen.queryByText("documentPreview.unavailableTitle") !== null).toBe(!on);
  });

  it.each(["pdf", "file"])("a document opened by its record: %s", async (type) => {
    const { default: Page } = await import("@/pages/DocumentPreviewPage");
    render(<MemoryRouter initialEntries={[`/document-viewer?type=${type}&title=Report&material=laws%2F1`]}><Page /></MemoryRouter>);
    expect(screen.queryByText(FILE_TEXT) !== null).toBe(on);
    if (on) expect(fetch).not.toHaveBeenCalled();
    else await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls[0]?.[0]).toContain("/document-preview?material=laws%2F1"));
  });

  it("a case's photo", async () => {
    const { caseImageSources, CASE_PLACEHOLDER_IMAGE } = await import("@/lib/case-images");
    const { MissingPhotoNote } = await import("@/components/MissingPhotoNote");
    expect(caseImageSources(null, PHOTO).candidates).toEqual(on ? [CASE_PLACEHOLDER_IMAGE] : [PHOTO, CASE_PLACEHOLDER_IMAGE]);
    const { container } = render(<MissingPhotoNote urls={[null, PHOTO]} />);
    expect(container.textContent).toBe(on ? PHOTO_TEXT : "");
  });

  it("a person's photo", async () => {
    const { EntityAvatar } = await import("@/components/EntityAvatar");
    const { container } = render(<EntityAvatar kind="person" src={PHOTO} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(on ? undefined : PHOTO);
  });

  it("links and pictures inside text", async () => {
    const { withoutMissingFiles, noFilesPlugins } = await import("@/lib/no-files");
    const { default: Markdown } = await import("react-markdown");
    const html = `<p><a href="${CMS_FILE}">a</a><a href="${PUBLISHER}">b</a><img src="${PHOTO}"></p>`;
    const out = withoutMissingFiles(html);
    if (on) {
      expect(out).toContain(PHOTO_TEXT);
      expect(out).not.toContain("<img");
      expect(out).toContain(`href="${PUBLISHER}"`);
      expect(out).toContain("/document-viewer?type=file");
    } else expect(out).toBe(html);

    const { container } = render(<Markdown rehypePlugins={noFilesPlugins()}>{`[a](${CMS_FILE}) [b](${PUBLISHER}) ![c](${PHOTO})`}</Markdown>);
    expect(hrefs()).toEqual([on ? linkTo(CMS_FILE) : CMS_FILE, PUBLISHER]);
    expect(container.querySelector("img") === null).toBe(on);
    expect(container.textContent?.includes(PHOTO_TEXT)).toBe(on);
  });
});

it("both texts are in Nepali for a Nepali reader", async () => {
  vi.stubEnv("VITE_NO_FILES", "true");
  lang.language = "ne";
  const { DocumentNotice } = await import("@/components/DocumentNotice");
  const { MissingPhotoNote } = await import("@/components/MissingPhotoNote");
  render(<><DocumentNotice refusal={{ why: "missing" }} checkUrl="" returnUrl="" /><MissingPhotoNote urls={[PHOTO]} /></>);
  expect(screen.getByRole("alert").textContent).toBe("यो फाइल यहाँ उपलब्ध छैन");
  expect(screen.getByText("यो तस्बिर यहाँ उपलब्ध छैन")).toBeTruthy();
});
