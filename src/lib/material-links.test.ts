import { describe, expect, it } from "vitest";

import {
  isClosedFileLink,
  getMaterialSourceLinks,
  isOriginalClosed,
  isWithheldPendingRedaction,
} from "./material-links";

import type { Material } from "@/services/datalake-api";

describe("getMaterialSourceLinks", () => {
  it("distinguishes an HTML source page from downloadable document files", () => {
    const material = {
      "@id": "https://jawafdehi.org/material/ciaa_press_release/2402",
      associatedMedia: [
        {
          contentUrl: "https://ciaa.gov.np/pressrelease/2402",
          encodingFormat: "text/html",
          "jawafdehi:linkRole": "SOURCE_PAGE",
        },
        {
          contentUrl: "https://files.example.org/charge-sheet.doc",
          "jawafdehi:linkRole": "RAW",
        },
      ],
    } as Material;

    expect(getMaterialSourceLinks(material)).toEqual([
      expect.objectContaining({
        extension: null,
        isExternal: true,
        label: "Original source page",
      }),
      expect.objectContaining({
        extension: "doc",
        isExternal: false,
        label: ".DOC",
      }),
    ]);
  });
});

describe("getMaterialSourceLinks only previews files the viewer can load", () => {
  // ppmo/13253 (PPMO annual report 2082): its only PDF is on the publisher's
  // CDN, which the /document-preview proxy refuses, so the viewer could only
  // fail. It must be a direct link to the original instead.
  const PUBLISHER_PDF =
    "https://giwmscdnone.gov.np/media/pdf_upload/%E0%A4%B5%E0%A4%BE%E0%A4%B0%E0%A5%8D%E0%A4%B7%E0%A4%BF%E0%A4%95_aokavxp.pdf";

  it("links a publisher-hosted PDF directly, still labelled PDF", () => {
    const material = {
      "@id": "https://jawafdehi.org/material/ppmo/13253",
      associatedMedia: [{ contentUrl: PUBLISHER_PDF, encodingFormat: "application/pdf" }],
    } as Material;

    expect(getMaterialSourceLinks(material)).toEqual([
      expect.objectContaining({ href: PUBLISHER_PDF, label: "PDF", previewType: undefined }),
    ]);
  });

  it("still previews a PDF on our own bucket", () => {
    const ours = "https://s3.jawafdehi.org/case_uploads/ppmo-report.pdf";
    const material = {
      "@id": "https://jawafdehi.org/material/ppmo/1",
      associatedMedia: [{ contentUrl: ours, encodingFormat: "application/pdf" }],
    } as Material;

    expect(getMaterialSourceLinks(material)).toEqual([
      expect.objectContaining({ href: ours, label: "PDF", previewType: "pdf" }),
    ]);
  });
});

describe("getMaterialSourceLinks withholds staff-only originals", () => {
  const ours = (key: string) => `https://s3.jawafdehi.org/case_uploads/${key}`;
  const material = (media: Record<string, string>[]) =>
    ({ "@id": "https://jawafdehi.org/material/ag/1", associatedMedia: media }) as Material;

  it("never links our unredacted transcript or PDF when redacted copies exist", () => {
    const hrefs = getMaterialSourceLinks(
      material([
        { contentUrl: ours("orig.pdf"), "jawafdehi:linkRole": "RAW" },
        { contentUrl: ours("red.pdf"), "jawafdehi:linkRole": "REDACTED_PDF" },
        { contentUrl: ours("orig.md"), "jawafdehi:linkRole": "MARKDOWN" },
        { contentUrl: ours("red.md"), "jawafdehi:linkRole": "REDACTED_MARKDOWN" },
        { contentUrl: "https://ag.gov.np/x.pdf", "jawafdehi:linkRole": "PRIMARY" },
      ]),
    ).map((l) => l.href);

    expect(hrefs).not.toContain(ours("orig.md"));
    expect(hrefs).not.toContain(ours("orig.pdf"));
    expect(hrefs).toEqual(
      expect.arrayContaining([ours("red.md"), ours("red.pdf"), "https://ag.gov.np/x.pdf"]),
    );
  });

  it("leaves a document with no redacted copy alone", () => {
    const hrefs = getMaterialSourceLinks(
      material([{ contentUrl: ours("orig.md"), "jawafdehi:linkRole": "MARKDOWN" }]),
    ).map((l) => l.href);
    expect(hrefs).toEqual([ours("orig.md")]);
  });
});

describe("getMaterialSourceLinks never renders a private-bucket link", () => {
  it("drops a link into the staff-only originals bucket, even with no redacted sibling", () => {
    const material = {
      "@id": "https://jawafdehi.org/material/ag/1",
      associatedMedia: [
        {
          contentUrl: `https://private-originals.jawafdehi.org/case_uploads/${"b".repeat(64)}.md`,
          "jawafdehi:linkRole": "MARKDOWN",
        },
        {
          contentUrl: "https://ciaa.gov.np/charge-sheet.pdf",
          "jawafdehi:linkRole": "RAW",
        },
      ],
    } as Material;
    const hrefs = getMaterialSourceLinks(material).map((l) => l.href);
    expect(hrefs).toEqual(["https://ciaa.gov.np/charge-sheet.pdf"]);
  });
});

describe("an original we hold that is not public", () => {
  const CLOSED = "https://closed-test.jawafdehi.org/a.pdf";
  const PAGE = "https://ciaa.gov.np/pressrelease/1";
  const TEXT = "https://s3.jawafdehi.org/case_uploads/a.md";
  const material = (pdf?: unknown): Material =>
    ({
      "@id": "https://jawafdehi.org/material/ag/1",
      associatedMedia: [
        { contentUrl: CLOSED, "jawafdehi:linkRole": "RAW" },
        { contentUrl: TEXT, "jawafdehi:linkRole": "REDACTED_MARKDOWN" },
        { contentUrl: PAGE, "jawafdehi:linkRole": "SOURCE_PAGE" },
      ],
      ...(pdf === undefined ? {} : { "jawafdehi:artifacts": { pdf } }),
    }) as Material;
  const hrefs = (data: Material) => getMaterialSourceLinks(data).map((l) => l.href);

  it("drops only the closed file, and keeps the source page and our text", () => {
    expect(isOriginalClosed(material({ closed: true }))).toBe(true);
    expect(hrefs(material({ closed: true }))).toEqual([TEXT, PAGE]);
  });

  it.each([
    ["the publisher's address", PAGE, false],
    ["the storage we publish from", TEXT, false],
    ["an address of ours that is neither", CLOSED, true],
    ["no address", undefined, false],
  ])("isClosedFileLink, %s: %s is %s", (_, href, expected) => {
    expect(isClosedFileLink(material({ closed: true }), href)).toBe(expected);
    // Never without the API's word that the original is closed.
    expect(isClosedFileLink(material({ closed: false }), href)).toBe(false);
    expect(isClosedFileLink(material(), href)).toBe(false);
  });

  it.each([[undefined], [null], [{}], [{ closed: false }], [{ closed: "true" }]])("changes nothing for %o", (pdf) => {
    expect(isOriginalClosed(material(pdf))).toBe(false);
    expect(hrefs(material(pdf))).toEqual([CLOSED, TEXT, PAGE]);
  });
});

describe("documents withheld pending redaction (JAW-167)", () => {
  const OURS = "https://s3.jawafdehi.org/case_uploads/abc.pdf";
  const pending = {
    contentUrl: OURS,
    "jawafdehi:linkRole": "RAW",
    "jawafdehi:withheld": "PENDING_REDACTION",
  };
  const material = (extra: Partial<Material>): Material =>
    ({ "@id": "https://jawafdehi.org/material/ag/1", ...extra }) as Material;

  it("never renders a flagged original, even with no redacted copy", () => {
    expect(getMaterialSourceLinks(material({ associatedMedia: [pending] }))).toEqual([]);
  });

  it("is pending when the API summary says so", () => {
    const data = material({
      associatedMedia: [],
      "jawafdehi:artifacts": { pdf: { original: true, redacted: false, withheld_pending_redaction: true } },
    });
    expect(isWithheldPendingRedaction(data)).toBe(true);
  });

  it("is pending when a stale payload still carries the flagged link", () => {
    expect(isWithheldPendingRedaction(material({ associatedMedia: [pending] }))).toBe(true);
  });

  it("is not pending once a redacted PDF exists, or for an ordinary document", () => {
    const redacted = material({
      associatedMedia: [pending],
      "jawafdehi:artifacts": { pdf: { original: true, redacted: true, withheld_pending_redaction: false } },
    });
    expect(isWithheldPendingRedaction(redacted)).toBe(false);
    expect(
      isWithheldPendingRedaction(
        material({ associatedMedia: [{ contentUrl: OURS, "jawafdehi:linkRole": "RAW" }] }),
      ),
    ).toBe(false);
  });
});

describe("the record a file is opened by", () => {
  const linkOf = (contentUrl: string, role: string) =>
    getMaterialSourceLinks({
      "@id": "https://jawafdehi.org/material/laws/1",
      associatedMedia: [{ contentUrl, "jawafdehi:linkRole": role }],
    } as unknown as Parameters<typeof getMaterialSourceLinks>[0])[0]?.material;

  it("is set on our redacted PDF only", () => {
    expect(linkOf("https://s3.jawafdehi.org/a.pdf", "REDACTED_PDF")).toBe("laws/1");
    expect(linkOf("https://s3.jawafdehi.org/a.md", "REDACTED_MARKDOWN")).toBeUndefined();
    expect(linkOf("https://s3.jawafdehi.org/a.pdf", "RAW")).toBeUndefined();
    expect(linkOf("https://publisher.example/a.pdf", "REDACTED_PDF")).toBeUndefined();
  });
});
