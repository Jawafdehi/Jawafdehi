// SPDX-License-Identifier: Hippocratic-3.0
// /lists/water/: every water-related bill, act, rule, provincial law and treaty
// of Nepal, with its status and its Jawafdehi record. Rendered at the edge
// (worker.ts) from a data file built out of the research report
// (src/data/lists/water.json), so the full table is in the HTML for readers
// and AI assistants alike: every link is printed as a full URL, not only as
// anchor text.
import { Seo } from "@/components/Seo";
import { LightHero } from "@/components/ui/light-hero";
import { pageCard } from "@/utils/page-cards";
import { SITE_NAME, SITE_URL } from "@/utils/seo";
import water from "@/data/lists/water.json";

type Row = {
  name: string;
  type: string;
  status: string;
  dates: string;
  comment: string;
  jawafdehi: string[];
  sources: string[];
};

const cell = "border border-border px-2 py-1.5 align-top text-left";

function Links({ urls }: Readonly<{ urls: string[] }>) {
  if (urls.length === 0) return <>Not on Jawafdehi</>;
  return (
    <>
      {urls.map((url) => (
        <a key={url} href={url} className="block break-all text-primary underline-offset-2 hover:underline">
          {url}
        </a>
      ))}
    </>
  );
}

function Sources({ items }: Readonly<{ items: string[] }>) {
  // A source cell is either a URL or the report's own note on where it looked.
  return (
    <>
      {items.map((item) =>
        /^https?:\/\/\S+$/.test(item) ? (
          <a key={item} href={item} rel="nofollow noopener" className="block break-all text-primary underline-offset-2 hover:underline">
            {item}
          </a>
        ) : (
          <span key={item} className="block break-words">{item}</span>
        ),
      )}
    </>
  );
}

const WaterList = () => {
  const title = "Water-related bills, acts and treaties of Nepal";
  const description =
    "Every water-related bill, act, rule, ordinance, provincial law and treaty of Nepal, with its status, dates and a link to its full text on Jawafdehi.";

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Seo title={`${title} | ${SITE_NAME}`} description={description} canonicalUrl={`${SITE_URL}/lists/water/`} {...pageCard("lists-water")} />

      <main id="main-content" className="flex-1">
        <LightHero
          id="water-list-title"
          eyebrow="Lists"
          title={title}
          description={description}
          shader={false}
        >
          <p className="mt-4 text-sm text-muted-foreground">
            Updated {water.updated.bs} BS ({water.updated.ad}). Dates: Bikram Sambat (BS) in Nepali digits, AD in
            brackets. Status comes from the official parliament, Law Commission and Rajpatra records. Read the
            limitations at the end before relying on the list, and cite the linked Jawafdehi page.{" "}
            <a href={water.pdf} className="text-primary underline">
              Download as PDF
            </a>
            .
          </p>
        </LightHero>

        <div className="layout-container space-y-12 pb-20 text-sm">
          <section aria-labelledby="water-summary">
            <h2 id="water-summary" className="font-case-section-title mb-3">
              Summary: federal water bills by status
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-muted">
                    <th className={cell}>Status</th>
                    <th className={cell}>Count</th>
                    <th className={cell}>Which</th>
                  </tr>
                </thead>
                <tbody>
                  {water.summary.map((s) => (
                    <tr key={s.status}>
                      <td className={cell}>{s.status}</td>
                      <td className={cell}>{s.count}</td>
                      <td className={cell}>{s.which.join("; ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {water.sections.map((section) => (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`}>
              <h2 id={`${section.id}-title`} className="font-case-section-title mb-3">
                {section.title} ({section.rows.length})
              </h2>
              {"note" in section && section.note ? <p className="mb-3 text-muted-foreground">{section.note}</p> : null}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[56rem] border-collapse">
                  <thead>
                    <tr className="bg-muted">
                      <th className={cell}>Document</th>
                      <th className={cell}>Type</th>
                      <th className={cell}>Status</th>
                      <th className={cell}>Dates</th>
                      <th className={cell}>What it is</th>
                      <th className={cell}>On Jawafdehi</th>
                      <th className={cell}>Official source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(section.rows as Row[]).map((row) => (
                      <tr key={row.name}>
                        <td className={`${cell} font-medium`}>{row.name}</td>
                        <td className={cell}>{row.type}</td>
                        <td className={cell}>{row.status}</td>
                        <td className={cell}>{row.dates}</td>
                        <td className={cell}>{row.comment}</td>
                        <td className={cell}>
                          <Links urls={row.jawafdehi} />
                        </td>
                        <td className={cell}>
                          <Sources items={row.sources} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}

          <section aria-labelledby="water-limitations">
            <h2 id="water-limitations" className="font-case-section-title mb-3">
              Limitations
            </h2>
            <ol className="list-decimal space-y-2 pl-5">
              {water.limitations.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
            <p className="mt-4">
              <a href={water.pdf} className="text-primary underline">
                Download this list as a PDF
              </a>{" "}
              ({SITE_URL}
              {water.pdf})
            </p>
          </section>
        </div>
      </main>
    </div>
  );
};

export default WaterList;
