import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

import { EvidenceSection } from "@/components/case-detail/evidence-section";
import en from "@/i18n/locales/en.json";
import ne from "@/i18n/locales/ne.json";
import { buildEvidenceRow, evidenceOrigin, evidenceVideo } from "@/lib/evidence-sources";
import { youtubeEmbedUrl, youtubeId } from "@/lib/youtube-embed";
import type { EvidenceEntry, SourceLink } from "@/types/jds";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}(${Object.values(opts).join(",")})` : key,
    i18n: { language: "ne" },
  }),
}));

afterEach(cleanup);

const BOILERPLATE = "Tanka Dahal, YouTube. Reference only (link and metadata; no transcript). Not an official or second source.";

// A Tanka Dahal citation as the API serves it once JawafdehiAPI#866 is live.
const tanka = (extra: Partial<NonNullable<EvidenceEntry["material"]>> = {}): EvidenceEntry => ({
  material_iri: "https://jawafdehi.org/material/social_media/20240328.f8cae70f",
  additional_details: "Reference only (not an authoritative source): Tanka Dahal, YouTube, from 20:58.",
  material: {
    display_name: "Chapter-1 : कान्तिपुरले कसरी घुमायो केसको सुइ? (Kantipur VS Rabi)",
    material_type: "social_media",
    urls: [{ link: "https://www.youtube.com/watch?v=ujGcljSn_ww", role: "SOURCE_PAGE" }],
    date_ad: "2024-03-28",
    description: BOILERPLATE,
    author: { name: "Tanka Dahal", url: null },
    ...extra,
  },
});

const doc: EvidenceEntry = {
  material_iri: "https://jawafdehi.org/material/document/1",
  additional_details: ".",
  material: { display_name: "Charge sheet (2081 Magh 1)", material_type: "document", urls: [] },
};

const renderSection = (evidence: EvidenceEntry[]) =>
  render(
    <MemoryRouter>
      <EvidenceSection evidence={evidence} title="Evidence" />
    </MemoryRouter>,
  );

describe("youtube helpers", () => {
  it("reads the id from every URL shape and rejects others", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=ujGcljSn_ww&t=5")).toBe("ujGcljSn_ww");
    expect(youtubeId("https://youtu.be/NnrG40fNCOQ?si=x")).toBe("NnrG40fNCOQ");
    expect(youtubeId("https://m.youtube.com/shorts/YmGWm03IgPI")).toBe("YmGWm03IgPI");
    expect(youtubeId("https://www.youtube.com/watch?v=ujGcljSn_ww")).toBe("ujGcljSn_ww");
    expect(youtubeId("https://www.youtube.com/watch?si=abc&v=ujGcljSn_ww")).toBe("ujGcljSn_ww");
    expect(youtubeId("https://www.youtube.com/watch?v=ujGcljSn_wwXYZ")).toBeNull();
    expect(youtubeId("https://www.youtube.com/@TechTanka")).toBeNull();
    expect(youtubeId("javascript://youtube.com/watch?v=ujGcljSn_ww")).toBeNull();
    expect(youtubeId("https://evil.com/watch?v=ujGcljSn_ww")).toBeNull();
  });

  it("starts the player at the cited time", () => {
    const at = (note: string) => {
      const v = evidenceVideo(tanka().material, note)!;
      return [v.start, v.startText];
    };
    expect(at("… Tanka Dahal, YouTube, from 20:58.")).toEqual([1258, "20:58"]);
    expect(at("from 62:03")).toEqual([3723, "62:03"]);
    expect(at("from 00:00.")).toEqual([0, ""]);
    expect(at(".")).toEqual([0, ""]);
    expect(new URL(youtubeEmbedUrl("abc", 1258)).searchParams.get("start")).toBe("1258");
    expect(new URL(youtubeEmbedUrl("abc")).searchParams.has("start")).toBe(false);
  });
});

describe("evidenceVideo / buildEvidenceRow", () => {
  it("makes a video row: channel from the API's author, no English boilerplate, no duplicate link", () => {
    const row = buildEvidenceRow(tanka(), 0);
    expect(row.video).toEqual({ id: "ujGcljSn_ww", start: 1258, startText: "20:58" });
    expect(row.details).toEqual([]);
    expect(row.actions).toEqual([{ kind: "source", href: "https://www.youtube.com/watch?v=ujGcljSn_ww", redacted: false }]);
    expect(row.origin).toMatchObject({ kind: "platform", label: "YouTube", account: "Tanka Dahal" });
    expect(row.origin?.href).toBeUndefined();
  });

  it("links the chip to the channel when the API knows its URL", () => {
    const row = buildEvidenceRow(tanka({ author: { name: "Tanka Dahal", url: "https://www.youtube.com/@TechTanka" } }), 0);
    expect(row.origin?.href).toBe("https://www.youtube.com/@TechTanka");
  });

  it("drops only the boilerplate: a real note on a video stays", () => {
    const row = buildEvidenceRow(tanka(), 0);
    expect(row.details).toEqual([]);
    for (const note of ["Interview with the CIB spokesperson at 12:00.", "Interview on YouTube with the CIB spokesperson."]) {
      expect(buildEvidenceRow({ ...tanka(), additional_details: note }, 0).details).toEqual([note]);
    }
    const prime = buildEvidenceRow(
      {
        material_iri: "https://jawafdehi.org/material/social_media/p",
        additional_details: "Prime Television YouTube, 2025-05-15",
        material: {
          display_name: "x",
          material_type: "social_media",
          urls: [{ link: "https://youtu.be/NnrG40fNCOQ", role: "RAW" }],
          description: "Prime Television YouTube video published on 2025-05-15 covering the TERAMOCS case.",
        },
      },
      0,
    );
    expect(prime.details).toEqual([]);
  });

  it("shows no channel name rather than guessing when the API has no author", () => {
    expect(buildEvidenceRow(tanka({ author: null }), 0).origin).toMatchObject({ label: "YouTube", account: undefined });
    expect(evidenceVideo(tanka().material, "")?.id).toBe("ujGcljSn_ww");
  });

  it("keeps the transcript button beside the video", () => {
    const row = buildEvidenceRow(
      {
        material_iri: "https://jawafdehi.org/material/social_media/20260420.d24c62f6",
        additional_details: "Prime Television YouTube, 2025-05-15",
        material: {
          display_name: "Prime Television YouTube — टेरामक्स खरिदमा भ्रष्टाचार",
          material_type: "social_media",
          urls: [
            { link: "https://youtu.be/NnrG40fNCOQ", role: "RAW" },
            { link: "https://s3.jawafdehi.org/case_uploads/a.md", role: "REDACTED_MARKDOWN" },
          ] as unknown as SourceLink[],
        },
      },
      0,
    );
    expect(row.actions.map((a) => a.kind)).toEqual(["text", "source"]);
  });

  it("leaves a source with no YouTube link a plain row (old API: urls empty)", () => {
    const row = buildEvidenceRow(tanka({ urls: [] }), 0);
    expect(row.video).toBeNull();
  });
});

describe("origin of a social post titled after an outlet", () => {
  it("never gives a YouTube video about Kantipur a Kantipur chip", () => {
    const origin = evidenceOrigin({
      group: "social",
      materialIri: "https://jawafdehi.org/material/social_media/x",
      title: "Rabi Lamichhane, Gagan Thapa VS Kantipur - Who is right?",
      links: [],
      description: BOILERPLATE,
    });
    expect(origin).toMatchObject({ label: "YouTube" });
  });

  it("still names a news outlet from a news title", () => {
    const origin = evidenceOrigin({
      group: "news",
      materialIri: "https://jawafdehi.org/material/news/x",
      title: "Kantipur: forensic report",
      links: [],
    });
    expect(origin).toMatchObject({ label: "Kantipur" });
  });
});

describe("video card", () => {
  it("server-renders the thumbnail, chip, tag and links with no iframe", () => {
    const html = renderToString(
      <MemoryRouter>
        <EvidenceSection evidence={[tanka(), doc]} title="Evidence" />
      </MemoryRouter>,
    );
    expect(html).toContain('src="https://i.ytimg.com/vi/ujGcljSn_ww/hqdefault.jpg"');
    expect(html).toContain("caseSources.video.referenceOnly");
    expect(html).toContain("Tanka Dahal");
    expect(html).toContain('href="https://www.youtube.com/watch?v=ujGcljSn_ww"');
    expect(html).toContain("weeklyMeetings.youtube.heading");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("youtube-nocookie");
    expect(html).not.toContain("Reference only (link and metadata");
    expect(html).toContain("Charge sheet");
  });

  it("plays inline at the cited start on click, and a second press closes it", () => {
    const { container } = renderSection([tanka()]);
    const play = screen.getByRole("button", { name: /^ai\.videos\.play\(/ });
    expect(play.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector("iframe")).toBeNull();

    fireEvent.click(play);
    const src = new URL(container.querySelector("iframe")!.getAttribute("src")!);
    expect(src.origin).toBe("https://www.youtube-nocookie.com");
    expect(src.searchParams.get("start")).toBe("1258");
    expect(play.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(play);
    expect(container.querySelector("iframe")).toBeNull();
    expect(play.getAttribute("aria-expanded")).toBe("false");
  });

  it("always shows the reference-only tag, with or without a start time", () => {
    renderSection([tanka({}), { ...tanka(), material_iri: "https://jawafdehi.org/material/social_media/2", additional_details: "." }]);
    expect(screen.getAllByText("caseSources.video.referenceOnly")).toHaveLength(2);
    expect(screen.getAllByText(/^caseSources\.video\.from\(/)).toHaveLength(1);
  });
});

describe("video strings", () => {
  it("exist in both languages", () => {
    const keys = ["referenceOnly", "from"];
    for (const k of keys) {
      expect((en.caseSources.video as Record<string, string>)[k]).toBeTruthy();
      expect((ne.caseSources.video as Record<string, string>)[k]).toBeTruthy();
    }
    expect(ne.caseSources.video.referenceOnly).toBe("सन्दर्भ मात्र");
    // Reused: the play button label and the watch link.
    expect(ne.ai.videos.play).toContain("{{title}}");
    expect(ne.weeklyMeetings.youtube.heading).toBe("YouTube मा हेर्नुहोस्");
  });
});
