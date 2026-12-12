// Homepage hero: the digital archive first, MCP as one way into it.
//
// The page sells the archive: corruption cases, court records and the
// documents behind them, in one open record. The hero says that in as few
// words as possible, on a plain navy stage, beside a page of record with its
// lines blacked out (a few in crimson): the archive's subject, drawn rather
// than described. The archive search is the main action; the MCP is named once
// as the newest way in. Its own page is /mcp.
//
// Non-negotiables:
//   * a navy stage, the same --primary-surface navy as the report band and the
//     footer: the navbar is transparent over it at rest (Navbar.tsx,
//     DARK_HERO_PATHS), and SSR, no-JS and no-WebGL visitors see exactly this
//     (the record lines are plain markup, no shader)
//   * --accent-on-dark for crimson on navy (raw --accent is 2.6:1)
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/utils";

import { HeroSearchTypeahead } from "@/components/home/hero-search-typeahead";
import { WhatsNew } from "@/components/home/whats-new";

// The page of record: rows of blacked-out lines, every third ending in a
// crimson bar, spread evenly over the height of the words beside them. Widths
// are fixed per row, so it renders identically on the server and the client.
const RECORD_ROWS = Array.from({ length: 18 }, (_, i) => ({
  a: 18 + ((i * 37) % 30),
  b: 22 + ((i * 53) % 35),
  crimson: i % 3 === 0,
}));

// The phone's page of record: the first rows of the same page, as a short
// strip above the eyebrow (the hero's empty top on a phone), so it writes
// itself in and scans like the desktop one without sitting behind the words.
const MOBILE_RECORD_ROWS = RECORD_ROWS.slice(0, 6);

/** One row of the record; `step` staggers the write-in. */
function RecordRow({ row, i, step = 45 }: Readonly<{ row: (typeof RECORD_ROWS)[number]; i: number; step?: number }>) {
  return (
    <div className="flex gap-3">
      <span className="record-write h-3 rounded-sm bg-white/[0.08]" style={{ width: `${row.a}%`, ["--record-delay" as string]: `${150 + i * step}ms` }} />
      <span className="record-write h-3 rounded-sm bg-white/[0.16]" style={{ width: `${row.b}%`, ["--record-delay" as string]: `${230 + i * step}ms` }} />
      {row.crimson ? <span className="record-write h-3 w-[14%] rounded-sm bg-[hsl(var(--accent-on-dark))]/45" style={{ ["--record-delay" as string]: `${420 + i * step}ms` }} /> : null}
    </div>
  );
}

function RecordScan() {
  return (
    <span className="record-scan pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,transparent_0%,rgba(255,255,255,0.12)_50%,transparent_100%)] [background-size:100%_40%] bg-no-repeat [background-position:center] [mask-image:linear-gradient(to_left,transparent,#000_35%)]" />
  );
}

export function Hero() {
  const { t } = useTranslation();

  return (
    <section id="hero" className="relative isolate hero-under-chrome overflow-hidden bg-primary-surface">
      {/* The words and the page of record share one row, so the lines run
          exactly from the top of the eyebrow to the bottom of the search,
          whatever the language or the headline's wrapping. */}
      <div className="layout-container grid min-h-[calc(100svh-2.5rem-76px)] content-center py-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,42%)] lg:gap-12">
        <div className="col-start-1 row-start-1">
        {/* Phones and tablets: the record as a short strip over the eyebrow,
            in the space the centred hero leaves at the top. Same rows, same
            write-in and scan as the desktop column; still under reduced
            motion. From lg up the full page takes its own column instead. */}
        <div
          aria-hidden="true"
          className="relative mb-8 flex h-24 w-full max-w-sm flex-col justify-between overflow-hidden [mask-image:linear-gradient(to_right,#000_55%,transparent)] lg:hidden"
        >
          {MOBILE_RECORD_ROWS.map((row, i) => (
            <RecordRow key={i} row={row} i={i} step={70} />
          ))}
          <RecordScan />
        </div>
        {/* What's new: one pill above the eyebrow (components/home/whats-new). */}
        <div>
          <WhatsNew />
        </div>
        {/* Upright and one step up from the eyebrow default, so the motto
            reads at a comfortable size on navy (--accent-on-dark is 4.6:1). */}
        <p className="font-eyebrow text-sm tracking-[0.06em] text-[hsl(var(--accent-on-dark))] md:text-base">
          {t("home.hero.eyebrow")}
        </p>
        {/* Nepali is set at 0.8 of the English size: its 1.28 leading (which
            the matras need) then lands on the same line pitch as English's
            1.02, so the headline is the same height in both languages.
            Devanagari runs wider per character, so it gets a wider measure.
            Three slots so the crimson phrase can sit mid-sentence; the spaces
            live in the strings, since Nepali's tail joins the phrase (…ता|को). */}
        <h1 className="font-home-display mt-5 max-w-[16ch] text-[clamp(2.6rem,6vw,5.25rem)] text-primary-foreground [:root[lang=ne]_&]:max-w-[22ch] [:root[lang=ne]_&]:text-[clamp(2.08rem,4.8vw,4.2rem)]">
          {t("home.hero.titleLead")}
          <span className="hero-ink text-[hsl(var(--accent-on-dark))]">{t("home.hero.titleHighlight")}</span>
          {t("home.hero.titleTail")}
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-8 text-primary-foreground/75">{t("home.hero.description")}</p>
        <div className="flex">
          <HeroSearchTypeahead />
        </div>
        </div>

        <div
          aria-hidden="true"
          className={cn(
            // lg up only: the page of record takes its own column, the lines
            // running from the top of the eyebrow to the bottom of the search.
            // (Below lg it used to sit behind the words at a third of its
            // strength, where its movement was all but invisible; phones get
            // the strip above the eyebrow instead.)
            "relative hidden flex-col justify-between overflow-hidden lg:col-start-2 lg:row-start-1 lg:flex",
            "[mask-image:linear-gradient(to_left,#000_45%,transparent)]",
          )}
        >
          {/* Movement (index.css, .record-write / .record-scan): the lines write
              themselves in row by row, the crimson marks last, then a soft scan
              passes down now and then. Still under reduced motion. */}
          {RECORD_ROWS.map((row, i) => (
            <RecordRow key={i} row={row} i={i} />
          ))}
          <RecordScan />
        </div>
      </div>
    </section>
  );
}
