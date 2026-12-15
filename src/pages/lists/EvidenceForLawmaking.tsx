// SPDX-License-Identifier: Hippocratic-3.0
// /lists/evidence-for-lawmaking/: the white paper on how Members of Nepal's
// Federal Parliament can use Jawafdehi as a research desk, with seven worked
// examples and a proposal for a public-records partnership with Parliament.
// Rendered at the edge (worker.ts EDGE_STATIC_PAGES) like /lists/water/: no
// API call, so the whole paper is in the HTML for readers and AI assistants.
// The prose lives here; the tables (sources, records, the audit chart) come
// from src/data/lists/evidence-for-lawmaking.json and match the PDF beside it.
import type { ReactNode } from "react";

import { Seo } from "@/components/Seo";
import { LightHero } from "@/components/ui/light-hero";
import { cn } from "@/lib/utils";
import { pageCard } from "@/utils/page-cards";
import { SITE_NAME, SITE_URL } from "@/utils/seo";
import paper from "@/data/lists/evidence-for-lawmaking.json";

const PATH = "/lists/evidence-for-lawmaking/";
const J = "https://jawafdehi.org";
const cell = "border border-border px-3 py-2 align-top text-left";
const link = "text-primary underline underline-offset-2 hover:no-underline";

const fmt = (n: number) => n.toLocaleString("en-US");

function A({ href, children }: Readonly<{ href: string; children: ReactNode }>) {
  return (
    <a href={href} className={link}>
      {children}
    </a>
  );
}

function Section({
  id,
  title,
  tinted = false,
  children,
}: Readonly<{ id: string; title: string; tinted?: boolean; children: ReactNode }>) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("py-12 md:py-16", tinted && "bg-muted/50")}>
      <div className="layout-container">
        <h2 id={`${id}-title`} className="font-case-section-title mb-5">
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
}

function Cards({ items }: Readonly<{ items: Array<[string, ReactNode]> }>) {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {items.map(([title, body]) => (
        <div key={title} className="rounded-lg border border-border bg-background p-5">
          <h3 className="font-semibold text-primary">{title}</h3>
          <p className="mt-2 text-muted-foreground">{body}</p>
        </div>
      ))}
    </div>
  );
}

function Table({ head, rows }: Readonly<{ head: string[]; rows: ReactNode[][] }>) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-muted">
            {head.map((h) => (
              <th key={h} className={cell}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={cell}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Use({ title, situation, points, note }: Readonly<{ title: string; situation: string; points: ReactNode[]; note: string }>) {
  return (
    <article className="rounded-lg border border-border bg-background p-5">
      <h3 className="font-semibold text-primary">{title}</h3>
      <p className="mt-1 italic text-muted-foreground">{situation}</p>
      <ul className="mt-3 list-disc space-y-2 pl-5">
        {points.map((p, i) => (
          <li key={i}>{p}</li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted-foreground">{note}</p>
    </article>
  );
}

function Example({
  id,
  title,
  question,
  path,
  found,
  limits,
  children,
}: Readonly<{ id: string; title: string; question: string; path: ReactNode; found: ReactNode; limits?: string; children?: ReactNode }>) {
  return (
    <div id={id} className="border-t border-border pt-6">
      <h3 className="font-home-display text-xl text-primary">{title}</h3>
      <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
        <dt className="font-semibold text-primary">Question</dt>
        <dd>{question}</dd>
        <dt className="font-semibold text-primary">Path</dt>
        <dd>{path}</dd>
        <dt className="font-semibold text-primary">Found</dt>
        <dd>{found}</dd>
        {limits ? (
          <>
            <dt className="font-semibold text-primary">Limits</dt>
            <dd>{limits}</dd>
          </>
        ) : null}
      </dl>
      {children}
    </div>
  );
}

function List({ items }: Readonly<{ items: ReactNode[] }>) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

// Irregularities as a share of the amount audited, by ministry: plain bars, so
// the chart is in the server-rendered HTML and prints without a script.
function IrregularityBars() {
  const { rows, averagePct, highlight } = paper.irregularity;
  const max = 17; // room after the longest bar for its label
  const pc = (v: number) => `${(v / max) * 100}%`;
  return (
    <figure className="mt-6" aria-labelledby="a4-chart-title">
      <p id="a4-chart-title" className="font-semibold text-primary">
        Physical infrastructure: 5.73% of audited spending irregular, three times the federal average
      </p>
      <p className="text-sm text-muted-foreground">
        Irregularities as a share of the amount audited, FY 2081/82, the ten ministries with the largest
        irregularities. Ministry names as in the report.
      </p>
      <table className="mt-4 w-full border-collapse text-sm">
        <caption className="sr-only">Irregularities as a share of amount audited, by ministry</caption>
        <tbody>
          {rows.map((r) => {
            const hot = r.ministry === highlight;
            return (
              <tr key={r.ministry}>
                <th scope="row" className={cn("w-[42%] py-1 pr-3 text-left font-normal", hot && "font-semibold text-accent")}>
                  {r.ministry}
                </th>
                <td className="py-1">
                  <div className="relative h-5">
                    <div
                      className={cn("absolute inset-y-0 left-0 rounded-sm", hot ? "bg-accent" : "bg-primary-surface/70")}
                      style={{ width: pc(r.pct) }}
                    />
                    <span aria-hidden="true" className="absolute -inset-y-1 border-l-2 border-dashed border-foreground/50" style={{ left: pc(averagePct) }} />
                    {/* A long bar carries its value inside, so it never runs off a phone screen. */}
                    {r.pct / max > 0.5 ? (
                      <span
                        className="absolute top-0 pr-2 text-right font-mono text-xs leading-5 text-primary-foreground"
                        style={{ width: pc(r.pct) }}
                      >
                        {`${r.pct.toFixed(2)}%`}
                      </span>
                    ) : (
                      <span className="absolute top-0 pl-2 font-mono text-xs leading-5" style={{ left: pc(Math.max(r.pct, averagePct)) }}>
                        {`${r.pct.toFixed(2)}%`}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <figcaption className="mt-2 text-sm text-muted-foreground">
        Source: Auditor General&rsquo;s 63rd Annual Report, 2083, table on PDF page 37. Dashed line: federal average,{" "}
        {averagePct}%.
      </figcaption>
    </figure>
  );
}

const TOC: Array<[string, string]> = [
  ["summary", "Summary"],
  ["s1", "The problem"],
  ["s2", "What Jawafdehi is"],
  ["s3", "Seven uses"],
  ["s4", "How to use it"],
  ["s5", "Principles"],
  ["s6", "The partnership"],
  ["s7", "What we offer"],
  ["annex-a", "Annex A"],
  ["annex-b", "Annex B"],
  ["annex-c", "Annex C"],
];

const EvidenceForLawmaking = () => {
  const title = "Evidence for lawmaking";
  const description =
    "Jawafdehi as a research desk for Nepal's Federal Parliament: seven uses for Members of Parliament, and a proposal to complete Parliament's public record together.";
  const pdfUrl = `${SITE_URL}${paper.pdf}`;

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Seo
        title={`${title}: a white paper for Members of Parliament | ${SITE_NAME}`}
        description={description}
        canonicalUrl={`${SITE_URL}${PATH}`}
        {...pageCard("lists-evidence-for-lawmaking")}
      />

      <main id="main-content" className="flex-1 text-[17px] leading-7">
        <LightHero id="evidence-title" eyebrow="White paper" title={title} description={description} shader={false} tight>
          <p className="mt-4 text-sm text-muted-foreground">
            Jawafdehi Initiative · <span lang="ne">जवाफदेही इनिशिएटिभ</span> · {paper.updated.ad} ({paper.updated.bs} BS).
            Counts and examples are from the live archive on that date.{" "}
            <a href={paper.pdf} className={link}>
              Download as PDF
            </a>
            .
          </p>
          <nav aria-label="Sections" className="mt-6 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {TOC.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="text-primary underline-offset-2 hover:underline">
                {label}
              </a>
            ))}
          </nav>
        </LightHero>

        <Section id="summary" title="Every MP can have a research desk today">
          <p className="max-w-3xl text-lg">
            Jawafdehi gives every Member of Parliament one free, bilingual, searchable archive of the laws, judgments,
            audits, budgets and committee records that legislative work depends on. With Parliament&rsquo;s help in
            filling the gaps in its own public records, it can be made complete.
          </p>
          <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
            {(
              [
                [fmt(paper.totals.documents), `public documents from ${paper.totals.sources} sources`],
                ["10,555", "Supreme Court precedents"],
                ["623", "Auditor General reports"],
                ["677", "House committee documents"],
              ] as const
            ).map(([n, l]) => (
              <div key={l} className="rounded-lg border border-border p-4">
                <p className="font-mono text-2xl font-semibold text-primary md:text-3xl">{n}</p>
                <p className="mt-1 text-sm text-muted-foreground">{l}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 grid gap-8 md:grid-cols-2">
            <div className="space-y-4">
              <p>
                <b>The problem.</b> MPs draft, review and debate laws with little research support. The documents they
                need are spread across dozens of government websites, mostly as scanned Nepali PDFs, and a bill can
                reach a committee shortly before it is discussed.
              </p>
              <p>
                <b>What Jawafdehi holds.</b> Over 3,000 federal and provincial laws and Rajpatra notices, 43,389 court
                orders, 3,601 CIAA press releases, 100,509 charge sheets, the 2083/84 federal budget line by line, and
                the 1,113-page 63rd Annual Report of the Auditor General. Every answer links to the original document.
              </p>
              <p>
                <b>What we offer now.</b> Training for MPs&rsquo; staff and committee secretaries, a pilot with one
                committee, and a contact for questions.
              </p>
            </div>
            <div className="rounded-lg bg-muted p-6">
              <h3 className="font-home-display text-xl text-primary">The ask</h3>
              <p className="mt-3">
                Everything we hold comes from what institutions already publish. Parliament&rsquo;s own records are where
                the gaps are largest: we hold no House or National Assembly proceedings and no bill status.
              </p>
              <p className="mt-3">
                We propose that Parliament share, in an orderly way, the records it already makes public.{" "}
                <b>Public records only. We are not asking for confidential or internal records.</b>
              </p>
              <p className="mt-3">
                In return, Parliament&rsquo;s own work becomes searchable, linked to the laws, judgments and audits it
                concerns, and free for every MP, staff member and citizen.
              </p>
            </div>
          </div>
        </Section>

        <Section id="s1" title="1. The record is public, but scattered and slow to find" tinted>
          <Cards
            items={[
              [
                "Scattered",
                <>
                  One question about cooperatives means visiting the Law Commission for the Act, the Rajpatra for its
                  2081 and 2083 amendments, seven provincial law portals, Nepal Kanoon Patrika for precedents, the
                  Auditor General and the Finance Committee. Jawafdehi collects from {paper.totals.sources} sources run by{" "}
                  {paper.totals.publishers} named publishers.
                </>,
              ],
              [
                "Hard to read",
                "Most of these documents are scanned Nepali PDFs that ordinary search cannot read. Even after our OCR, 61 of the 1,113 pages of the Auditor General's 63rd Annual Report remain unreadable.",
              ],
              [
                "Little time, little help",
                "Bill texts can reach committee members shortly before discussion, and individual MPs have little dedicated research support.",
              ],
            ]}
          />
          <p className="mt-6 max-w-3xl">
            So speeches and amendments lean on news reports, party briefings and memory. General AI assistants now fill
            part of the gap, but they rarely cite Nepali primary sources and can invent references.
          </p>
        </Section>

        <Section id="s2" title="2. One archive, linked, in Nepali, with every source cited">
          <p className="mb-6 max-w-3xl text-lg">
            Jawafdehi is an open archive of {fmt(paper.totals.documents)} public documents, with the people,
            organisations and court cases they mention. It is run by Jawafdehi Initiative, an independent, non-biased
            civic organisation.
          </p>
          <Table
            head={["What an MP needs", "What we hold, 14 December 2026"]}
            rows={[
              ["The law as it stands", "821 Acts, regulations and bills; 2,236 Rajpatra notices; about 680 provincial laws; 17 treaties"],
              ["How courts read it", "10,555 Supreme Court precedents; 43,389 court orders; searchable records of cases in every court"],
              ["Whether it works", "623 Auditor General reports; 3,601 CIAA press releases; 100,509 charge sheets; 239 sets of cabinet decisions"],
              ["What Parliament already said", "677 documents from 8 House committees"],
              ["The money", "The 2083/84 Red Book, line by line; 2,117 development finance records; 205,826 tender notices"],
              ["The constituency", "All 7 provinces, 77 districts, 753 local units and their wards; 2,104 local government documents"],
            ]}
          />
          <p className="mt-6 max-w-3xl">
            Three things set it apart from a web search. It reads Nepali, including scanned documents and romanised
            spellings. Every answer points to the page of the original document. And the records are linked: a law, the
            judgments that interpret it, the audits that test it and the committee decisions about it can be found
            together.
          </p>
        </Section>

        <Section id="s3" title="3. Seven uses across the legislative cycle" tinted>
          <p className="mb-6 max-w-3xl">
            Each example was run on live Jawafdehi data on 14 December 2026. The full research path, with links to every
            document, is in <A href="#annex-a">Annex A</A>.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <Use
              title="Drafting a bill"
              situation="An MP wants stronger protection for savers in cooperatives."
              points={[
                <>
                  The federal Cooperative Act, 2074 and its 2075 regulation sit beside provincial cooperative Acts from
                  Koshi, Bagmati, Lumbini and Sudurpashchim, and regulations from Madhesh and Gandaki. One search returns{" "}
                  <b>381</b> legal texts.
                </>,
                "Supreme Court decision no. 10491 (2075 BS) upheld limits on savings collection as protection for depositors. Decision no. 7080 (2058 BS) ordered deposit protection to be made effective.",
              ]}
              note="The draft can build on what courts have accepted and avoid clashing with provincial law. Annex A.1"
            />
            <Use
              title="Reviewing a bill in committee"
              situation="The Ministry of Foreign Affairs' bill amending laws on Non-Resident Nepali citizens reaches committee."
              points={[
                "The Act it amends, the Non-Resident Nepali Act, 2064, is in the archive, with NRN Association declarations from 2005 to 2017.",
                <>
                  The draft and the public&rsquo;s comments, clause by clause, are at{" "}
                  <A href="https://nrn.jawafdehi.org/consultations/">nrn.jawafdehi.org/consultations</A>.
                </>,
                <>
                  News in the archive reports <b>590</b> NRN citizenship certificates issued in three months
                  (Onlinekhabar, 10 November 2026), a figure members can ask the ministry to confirm.
                </>,
              ]}
              note="Annex A.2"
            />
            <Use
              title="Preparing a speech or question"
              situation="An MP has three minutes on public financial discipline."
              points={[
                <>
                  The Auditor General&rsquo;s 63rd Annual Report puts unsettled irregularities (<span lang="ne">बेरुजु</span>) at{" "}
                  <b>Rs 755.17 arba</b>. In FY 2081/82, Rs 88.09 arba was added and Rs 63.13 arba settled.
                </>,
                "The report says its recommendations are often not followed, so findings of the same kind recur year after year.",
                "It recommends that local account committees be independent of the executive.",
              ]}
              note="Annex A.3"
            />
            <Use
              title="Budget debate"
              situation="An MP questions the infrastructure budget."
              points={[
                <>
                  The 2083/84 Red Book gives the Ministry of Infrastructure Development <b>Rs 269.29 arba</b>, of which Rs
                  252.73 arba is capital and Rs 132.67 arba comes from foreign loans.
                </>,
                <>
                  In the Auditor General&rsquo;s last report, irregularities at the former Ministry of Physical
                  Infrastructure and Transport were <b>5.73%</b> of the amount audited, three times the federal average of
                  1.83%.
                </>,
              ]}
              note="Ministries were reorganised between the two years, so heads must be matched with care. Annex A.4"
            />
            <Use
              title="Oversight after a law passes"
              situation="Did the government act on what Parliament asked for?"
              points={[
                "On 18 Shrawan 2081 the Finance Committee called for a separate regulator for cooperatives.",
                "An amendment Act published on 31 March 2025 created a National Cooperative Regulatory Authority. Further amendments followed in April, July and September 2026.",
                "Our search found no document showing the Authority at work. That gap is the question to put to the minister.",
              ]}
              note="Annex A.5"
            />
            <Use
              title="Constituency work"
              situation="An MP from Dang prepares for a visit to Ghorahi."
              points={[
                <>
                  The Red Book allocates <b>Rs 21.16 crore</b> in 2083/84 to the Shahid Marg (Ghorahi to Maikot), down from
                  Rs 32.92 crore last year and Rs 63.94 crore spent two years earlier.
                </>,
                "A cabinet decision of 5 Jestha 2083 approved land in Ghorahi ward 11 for the Lamahi–Ghorahi–Tulsipur road.",
                "Jawafdehi also lists every ward office, related court cases and a 2083 Human Rights Commission study covering Kusunda households in Ghorahi.",
              ]}
              note="Annex A.6"
            />
            <div className="md:col-span-2">
              <Use
                title="Hearings for public appointments"
                situation="The Parliamentary Hearing Committee considers a nominee."
                points={[
                  "Staff can check the nominee's public record: court cases in which they are a named party, published accountability cases, CIAA notices, and Rajpatra appointment notices.",
                  "Limits matter here. Some courts withhold party names, spellings vary, and a case is not a finding of guilt. Private life is out of scope.",
                ]}
                note="The Annex shows the method without naming any person. Annex A.7"
              />
            </div>
          </div>
        </Section>

        <Section id="s4" title="4. Three ways in, all free">
          <p className="mb-6 max-w-3xl">
            Reading the archive needs no account; some tools, such as querying court records, need a free sign-in.
          </p>
          <Table
            head={["Way in", "Best for", "Address"]}
            rows={[
              ["Search the archive", "Finding a law, judgment, report or person by name or topic, in Nepali or English", <A key="j" href={J}>jawafdehi.org</A>],
              ["Ask in plain language", "A quick brief: ask a question, get an answer with links to each source", <A key="c" href="https://chat.jawafdehi.org">chat.jawafdehi.org</A>],
              ["Connect your own tools", "Staff who already use an AI assistant, or want data in a spreadsheet", "MCP connector and public API at api.jawafdehi.org"],
            ]}
          />
          <p className="mt-6 max-w-3xl">
            A typical session takes four steps. Ask the question in Nepali. Open the two or three sources the answer
            relies on and check the page it cites. Note each figure with its document and page. Then write the brief in
            your own words, with the citations, ready to share on Viber or print.
          </p>
        </Section>

        <Section id="s5" title="5. Principles and limits" tinted>
          <Cards
            items={[
              ["The same for everyone", "Every MP, party and independent gets the same tools and the same data. No office gets early access, special features or editorial favours."],
              [
                "Using the tool changes nothing about our cases",
                "Some MPs and their colleagues appear in Jawafdehi's accountability cases. Whether an office uses Jawafdehi, or works with us, has no bearing on whether or how a case is published. Everyone named in a case has the right of reply.",
              ],
              [
                "Ask what we record",
                <>
                  Any office can ask what our tools record about searches and how long it is kept, and we will answer in
                  writing: <A href="mailto:privacy@jawafdehi.org">privacy@jawafdehi.org</A>.
                </>,
              ],
              ["Research, not advice", "Nothing here is legal advice or Jawafdehi's position on a bill."],
              [
                "Know the gaps",
                "We hold no House or National Assembly proceedings and no bill status, and two House committees have only 2 documents each. OCR can misread names and figures, so check each figure against the original page, which every answer links to.",
              ],
            ]}
          />
        </Section>

        <Section id="s6" title="6. Completing the public record together">
          <p className="max-w-3xl text-lg">
            We propose that the Federal Parliament Secretariat share with Jawafdehi, in an orderly way, the records
            Parliament already makes public.
          </p>
          <div className="mt-6 rounded-lg bg-primary-surface p-6 text-primary-foreground">
            <p className="font-home-display text-xl">Public records only</p>
            <p className="mt-2">
              We are not asking for confidential, internal or restricted records, and we will not publish anything
              Parliament is not permitted to release. Every item will be checked against the Constitution, the rules of
              both Houses and the Right to Information Act before it is requested.
            </p>
          </div>
          <div className="mt-8 grid gap-8 md:grid-cols-2">
            <div>
              <h3 className="font-semibold text-primary">Why: Parliament&rsquo;s own record has the largest gaps</h3>
              <p className="mt-2 mb-4">
                Everything in Jawafdehi today was collected from what institutions publish on their websites. That misses
                documents never posted, posted late or as poor scans, or later taken down.
              </p>
              <Table
                head={["Public record", "What we hold"]}
                rows={[
                  ["Proceedings of the House and the National Assembly", "None"],
                  ["Bill status and stages", "None"],
                  ["Questions to ministers and their answers", "None"],
                  ["National Assembly committee documents", "None"],
                  ["House committee reports and decisions", "677, uneven: 2 each for two committees"],
                ]}
              />
              <p className="mt-2 text-sm text-muted-foreground">
                Full list in <A href="#annex-b">Annex B.1</A>.
              </p>
            </div>
            <div className="space-y-4">
              <h3 className="font-semibold text-primary">What Parliament gets back</h3>
              <List
                items={[
                  "A complete, searchable, bilingual record of its own work, at no cost.",
                  "That record linked to the laws, judgments, audits and budgets it concerns, so a committee can see what it decided and what happened next.",
                  "A research tool for every MP and staff member, equally.",
                  "Parliament's documents easier for citizens to find without writing to the Secretariat.",
                ]}
              />
              <h3 className="font-semibold text-primary">How to start</h3>
              <p>
                No new system is needed. A first step could be a regular handover of documents already on
                Parliament&rsquo;s website, or a single feed from one committee. We would show the results and fix
                problems before going further.
              </p>
              <h3 className="font-semibold text-primary">Independence stays</h3>
              <p>
                Providing records gives no say over Jawafdehi&rsquo;s cases or editorial work, and using Jawafdehi implies
                no endorsement by Parliament. Each document keeps Parliament as its publisher, with the original shown
                beside our text and a channel for corrections.
              </p>
            </div>
          </div>
        </Section>

        <Section id="s7" title="7. What we offer now" tinted>
          <div className="grid gap-8 md:grid-cols-2">
            <List
              items={[
                "A training session for MPs' personal staff and committee secretaries, in Nepali.",
                "A pilot with one committee: before each meeting on a bill, a pack of the related laws, precedents, audit findings and earlier committee decisions, each with its source.",
                <>
                  A contact for questions, corrections and missing documents:{" "}
                  <A href="mailto:inquiry@jawafdehi.org">inquiry@jawafdehi.org</A>.
                </>,
              ]}
            />
            <div>
              <h3 className="font-semibold text-primary">Planned, not yet built</h3>
              <p className="mb-2 text-sm text-muted-foreground">No dates committed.</p>
              <List
                items={[
                  "Profiles of current MPs and constituencies, from the 2082 election results.",
                  "A bill page joining a bill to the Acts it amends, related judgments and public comments.",
                  "Printable briefs straight from the chat.",
                  "Parliamentary proceedings and bill status, if the partnership goes ahead.",
                ]}
              />
            </div>
          </div>
        </Section>

        <Section id="annex-a" title="Annex A. Worked examples">
          <p className="mb-6 max-w-3xl">
            All searches were run by the Jawafdehi team on 14 December 2026, through the public tools in section 4. Page
            numbers refer to the PDF page; the printed page is given where it differs.
          </p>
          <div className="space-y-8">
            <Example
              id="a1"
              title="A.1 Drafting: protecting savers in cooperatives"
              question="What laws already govern savings and credit cooperatives, federally and in the provinces, and what have the courts said?"
              path={<>Search laws and provincial laws for &ldquo;<span lang="ne">सहकारी</span>&rdquo;; then Supreme Court precedents; then count cooperative cases in court records.</>}
              found={
                <List
                  items={[
                    <>
                      Federal: <A href={`${J}/material/legal_corpus/lawcommission-12756`}>Cooperative Act, 2074</A> and{" "}
                      <A href={`${J}/material/legal_corpus/lawcommission-13046`}>Cooperative Regulation, 2075</A>. 381 legal
                      texts match.
                    </>,
                    <>
                      Provincial: cooperative Acts of <A href={`${J}/material/koshi_province_law/koshi-805`}>Koshi</A>,{" "}
                      <A href={`${J}/material/bagmati_province_law/bagmati-6e87cead1c`}>Bagmati</A> and{" "}
                      <A href={`${J}/material/lumbini_province_law/lumbini-a374a1c39f`}>Lumbini</A> (all 2076) and{" "}
                      <A href={`${J}/material/sudurpashchim_province_law/sudurpashchim-b983f300f2`}>Sudurpashchim</A> (2075);
                      regulations of <A href={`${J}/material/madhesh_province_law/madhesh-db18823552`}>Madhesh</A> (2080) and a{" "}
                      <A href={`${J}/material/gandaki_province_law/gandaki-c0f08cf319`}>Gandaki amendment</A> (2080). Many
                      palikas have their own.
                    </>,
                    <>
                      <A href={`${J}/material/nkp/9557`}>Supreme Court decision no. 10491</A> (2075-01-05 BS): limits on
                      savings collection protect depositors and are not an unfair restriction.
                    </>,
                    <>
                      <A href={`${J}/material/nkp/7155`}>Supreme Court decision no. 7080</A> (2058-12-20 BS): mandamus
                      ordering effective protection of depositors&rsquo; money.
                    </>,
                    "Court records hold 1,270 cases whose case type names cooperatives, registered between 2075 and 2083 BS.",
                  ]}
                />
              }
              limits="Case counts reflect which courts Jawafdehi has collected, thinner for earlier years, so they show no trend on their own. Provincial coverage varies."
            />

            <Example
              id="a2"
              title="A.2 Committee review: the Non-Resident Nepali amendment bill"
              question="What does the bill change, what law does it amend, and what have others said?"
              path={<>Open the consultation page; search laws, NRN Association documents, news and precedents for &ldquo;<span lang="ne">गैरआवासीय नेपाली</span>&rdquo;.</>}
              found={
                <List
                  items={[
                    <>
                      The draft, the ministry&rsquo;s notice of 16 Mangsir 2083, and public comments by clause:{" "}
                      <A href="https://nrn.jawafdehi.org/consultations/">nrn.jawafdehi.org/consultations</A>.
                    </>,
                    <>
                      The Act being amended:{" "}
                      <A href={`${J}/material/legal_corpus/lawcommission-12591`}>Non-Resident Nepali Act, 2064</A>.
                    </>,
                    <>
                      What the diaspora has asked for: NRN Global Conference declarations, for example{" "}
                      <A href={`${J}/material/nrna/nrna-2nd-gcd-2789ff`}>2005</A> and{" "}
                      <A href={`${J}/material/nrna/nrna-8th-gc-declaration-ddb6cc`}>2017</A>.
                    </>,
                    <>
                      Practice: <A href={`${J}/material/news/20261128.389b47d5`}>590 NRN citizenship certificates in three months</A>{" "}
                      (Onlinekhabar, 10 November 2026);{" "}
                      <A href={`${J}/material/news/20261128.ddcc4c46`}>NRN citizenship &ldquo;limited to paper&rdquo;</A>{" "}
                      (Onlinekhabar, 24 October 2026).
                    </>,
                    <>
                      Related judgment: <A href={`${J}/material/nkp/9091`}>Supreme Court decision no. 10039</A> (2074 BS) on
                      voting by Nepali citizens abroad.
                    </>,
                  ]}
                />
              }
              limits="News figures should be confirmed with the ministry. We found no Supreme Court decision on the NRN Act itself."
            />

            <Example
              id="a3"
              title="A.3 Speech or question: unsettled audit irregularities"
              question="How large are unsettled irregularities, and is the problem shrinking?"
              path={
                <>
                  Open the <A href={`${J}/material/official_report/oag-13463`}>Auditor General&rsquo;s 63rd Annual Report, 2083</A>{" "}
                  (1,113 pages); search inside it for &ldquo;<span lang="ne">कुल बेरुजु</span>&rdquo;; read the page and table.
                </>
              }
              found={
                <List
                  items={[
                    "PDF page 984, printed 928. Carried from earlier reports: Rs 7 kharba 33 arba 19 crore.",
                    "In FY 2081/82: Rs 88 arba 9 crore added; Rs 63 arba 13 crore settled or cleared on review; Rs 2 arba 98 crore adjusted.",
                    <>
                      Updated total <b className="font-mono">Rs 7 kharba 55 arba 17 crore</b> (Rs 755.17 arba): federal
                      offices Rs 378.54 arba, local governments Rs 220.47 arba, committees and other bodies Rs 122.19 arba,
                      provincial offices Rs 33.97 arba.
                    </>,
                    "The Auditor General notes its directions are often not followed, so the same findings recur, and that local account committees that include executive members are not independent.",
                  ]}
                />
              }
              limits="The figures are the Auditor General's. 61 pages of this report could not be read by our OCR."
            />

            <Example
              id="a4"
              title="A.4 Budget debate: infrastructure"
              question="How much does the infrastructure ministry get, and what did auditors find last time?"
              path="Query the 2083/84 budget by ministry; open the Auditor General's table of irregularities by ministry (PDF page 37)."
              found={
                <List
                  items={[
                    <>
                      <A href={`${J}/material/mof/redbook-2083-84#page=371`}>Ministry of Infrastructure Development, 2083/84</A>:
                      Rs 269.29 arba in total, Rs 252.73 arba capital, Rs 132.67 arba from foreign loans. Last year&rsquo;s
                      revised estimate under the same code was Rs 102.66 arba.
                    </>,
                    "Auditor General, FY 2081/82: irregularities at the Ministry of Physical Infrastructure and Transport were Rs 7.10 arba of the Rs 123.93 arba audited.",
                  ]}
                />
              }
              limits="Ministries were reorganised for 2083/84, so the new ministry is not the body the auditors examined; compare programme heads, not ministry totals. Budget figures are estimates, not spending."
            >
              <IrregularityBars />
            </Example>

            <Example
              id="a5"
              title="A.5 Oversight: the cooperative regulator"
              question="The Finance Committee asked for a separate cooperative regulator. Was one created, and is it working?"
              path={<>Search committee documents for &ldquo;<span lang="ne">सहकारी</span>&rdquo;; search the Rajpatra and laws for amendments; search inside each amendment for &ldquo;<span lang="ne">प्राधिकरण</span>&rdquo; (authority).</>}
              found={
                <>
                  <ol className="space-y-2 border-l-2 border-border pl-4">
                    {(
                      [
                        ["4 Apr 2024", "Finance Committee asks for a progress report on cooperatives already declared troubled, within 7 days.", `${J}/material/parliament_finance/2079-16al7jsjzkp6le7o`, "Decision"],
                        ["2 Aug 2024", "Finance Committee draws attention to the need for a separate cooperative regulator.", `${J}/material/parliament_finance/2079-q419u6vphkij1n3k`, "Decision"],
                        ["31 Mar 2025", "Amendment Act creates the National Cooperative Regulatory Authority (new section 103क).", `${J}/material/rajpatra/2081-ari-60-01`, "Rajpatra"],
                        ["30 Apr 2026", "Cooperative (First Amendment) Ordinance, 2083.", `${J}/material/rajpatra/2083-ari-3-01`, "Rajpatra"],
                        ["9 Jul 2026", "Cooperative (First Amendment) Act, 2083.", `${J}/material/rajpatra/2083-ari-24-01`, "Rajpatra"],
                        ["21 Sep 2026", "Cooperative (First Amendment) Regulation, 2083.", `${J}/material/rajpatra/2083-sankhya-35-01`, "Rajpatra"],
                      ] as const
                    ).map(([d, text, href, label]) => (
                      <li key={d}>
                        <span className="mr-2 font-mono text-sm text-muted-foreground">{d}</span>
                        {text} <A href={href}>{label}</A>
                      </li>
                    ))}
                    <li className="font-semibold text-accent">
                      <span className="mr-2 font-mono text-sm">14 Dec 2026</span>No document found showing the Authority at
                      work.
                    </li>
                  </ol>
                  <p className="mt-3">
                    Related: the Youth and Small Entrepreneur Self-Employment Fund must recover Rs 67.20 crore in principal,
                    interest and penalties from 432 cooperatives (
                    <A href={`${J}/material/official_report/oag-13463`}>63rd report, PDF page 62</A>).
                  </p>
                </>
              }
              limits="Absence from our archive is not proof the Authority is not working. That is the question to put to the minister."
            />

            <Example
              id="a6"
              title="A.6 Constituency work: Ghorahi, Dang"
              question="What federal money and decisions affect Ghorahi, and what else is on record?"
              path={<>Search for &ldquo;<span lang="ne">घोराही</span>&rdquo;; query the budget for programmes naming Ghorahi; open the place page.</>}
              found={
                <List
                  items={[
                    <>
                      <A href={`${J}/entity/location/localunit/ghorahi-sub-metropolitian-city-51002`}>Ghorahi Sub-Metropolitan City</A>:
                      the place page links its executive office and ward offices.
                    </>,
                    <>
                      <A href={`${J}/material/mof/redbook-2083-84#page=392`}>
                        Shahid Marg (Ghorahi–Nuwagaun–Tila–Gharti Gaon–Thawang–Musikot–Maikot)
                      </A>
                      : Rs 21.16 crore in 2083/84, against Rs 32.92 crore revised last year and Rs 63.94 crore spent two years
                      earlier.
                    </>,
                    <>
                      <A href={`${J}/material/cabinet_decision/opmcm-568`}>Cabinet decision of 5 Jestha 2083</A>, item 7:
                      about 354.493 square metres in Ghorahi ward 11 approved for the Lamahi–Ghorahi–Tulsipur road project.
                    </>,
                    <>
                      <A href={`${J}/material/nhrc/nhrc-report-report-on-kusunda-community-20832`}>
                        Human Rights Commission study of the Kusunda community, 2083
                      </A>
                      , with households in Ghorahi wards 14 and 18.
                    </>,
                    "1,033 charge sheets and 61 court orders mention Ghorahi.",
                  ]}
                />
              }
              limits="We did not find the Auditor General's 2081/82 audit of Ghorahi in the archive, though we hold those of many other palikas."
            />

            <Example
              id="a7"
              title="A.7 Hearings: checking a nominee's public record"
              question="What is on the public record about a nominee to a constitutional body?"
              path="Search the archive for the name in Nepali and English; check the person's page if one exists; query court records for cases where they are a named party, searching a distinctive part of the name because spellings vary; check published accountability cases, CIAA press releases and Rajpatra appointment notices."
              found="Method only, without naming any person."
              limits="Some courts withhold party names, so no match does not mean no case. A case is an allegation until a court decides it. Private and family life are out of scope."
            />
          </div>
        </Section>

        <Section id="annex-b" title="Annex B. Sources and coverage" tinted>
          <p className="mb-6">
            {fmt(paper.totals.documents)} documents from {paper.totals.sources} sources, counted from the live registry on
            14 December 2026.
          </p>
          <h3 className="font-home-display mb-2 text-xl text-primary">B.1 Public parliamentary records we propose to request</h3>
          <p className="mb-4">Proposed list. Anything not public by rule comes off it.</p>
          <Table head={["Public record", "What we hold today", "Serves"]} rows={paper.records.map((r) => [r.record, r.held, r.serves])} />
          <h3 className="font-home-display mb-4 mt-10 text-xl text-primary">B.2 Sources held</h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-muted">
                  <th className={cell}>Folder</th>
                  <th className={cell}>Source</th>
                  <th className={cell}>Publisher</th>
                  <th className={`${cell} text-right`}>Documents</th>
                </tr>
              </thead>
              <tbody>
                {paper.sources.map((s) => (
                  <tr key={`${s.group}-${s.source}-${s.publisher}`}>
                    <td className={cell}>{s.group}</td>
                    <td className={cell}>{s.source}</td>
                    <td className={cell}>{s.publisher}</td>
                    <td className={`${cell} text-right font-mono`}>{fmt(s.documents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section id="annex-c" title="Annex C. Methods">
          <Cards
            items={[
              ["Data date", "All counts and examples were taken from the live archive on 14 December 2026."],
              [
                "Tools used",
                "Archive search, search inside a single document, the court-records query and the federal budget query, reached through Jawafdehi's MCP connector. The same results are available on jawafdehi.org and chat.jawafdehi.org.",
              ],
              [
                "How figures were checked",
                "Every figure was read from the document page or table, not a search snippet. Red Book figures are quoted as printed. Auditor General figures are converted from rupees in lakh and checked against the report's total row.",
              ],
              ["Choosing examples", "Topics were chosen to be useful to MPs of every party and to avoid singling out any sitting MP. Ghorahi, Dang is an illustration only."],
              ["Not legal advice", "This paper describes public documents. It does not interpret the law."],
            ]}
          />
          <p className="mt-8">
            <a href={paper.pdf} className={link}>
              Download this white paper as a PDF
            </a>{" "}
            ({pdfUrl})
          </p>
        </Section>
      </main>
    </div>
  );
};

export default EvidenceForLawmaking;
