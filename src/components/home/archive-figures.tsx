// The archive in four figures, in a section of their own directly under the
// hero (they used to sit inside it). Each figure links to the part of the
// archive it counts; the money figure carries the accent. Values come from
// Index.tsx, which fetches /api/statistics.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { AnimatedCount } from "@/components/ui/animated-count";
import { ArrowRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { localiseNumber } from "@/utils/number";

type ArchiveFiguresProps = {
  casesDocumented: string;
  totalBigo: string;
  materials: string;
  /** Exact page total under the materials figure; omitted until the API serves it. */
  materialPages?: string;
  courtCasesTracked: string;
};

type Figure = {
  label: string;
  value: string;
  href: string;
  /** The one figure that carries the accent — public money implicated. */
  highlight?: boolean;
  /** A smaller second line under the label. */
  detail?: string;
};

export function ArchiveFigures(props: Readonly<ArchiveFiguresProps>) {
  const { t, i18n } = useTranslation();
  const stats: Figure[] = [
    { value: props.casesDocumented, label: t("home.hero.stats.casesDocumented"), href: "/search/?type=case" },
    { value: props.totalBigo, label: t("home.hero.stats.totalBigo"), href: "/search/?type=case", highlight: true },
    {
      value: props.materials,
      label: t("home.hero.stats.materials"),
      href: "/materials/",
      detail: props.materialPages ? t("home.hero.stats.materialPages", { pages: props.materialPages }) : undefined,
    },
    { value: props.courtCasesTracked, label: t("home.hero.stats.courtCasesTracked"), href: "/search/?type=courtcase" },
  ];

  return (
    <section id="archive-figures" aria-label={t("home.figures.label")} className="py-12 md:py-16">
    <div className="layout-container grid grid-cols-2 gap-x-10 gap-y-10 xl:grid-cols-4">
      {stats.map(({ value, label, href, highlight, detail }) => (
        <Link
          key={label}
          to={href}
          // A ruled line over each figure, like the columns of a register; the
          // money figure's rule takes the accent, as its number does. The rule
          // darkens on hover, so the whole column reads as the link.
          className={cn(
            "group block border-t pt-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2",
            highlight ? "border-accent/70 hover:border-accent" : "border-border hover:border-primary/60",
          )}
        >
          <p
            className={cn(
              "font-home-display text-2xl leading-tight tabular-nums sm:text-3xl xl:text-4xl",
              highlight ? "text-accent" : "text-primary",
            )}
          >
            <FigureValue value={value} language={i18n.language} />
          </p>
          {/* Sentence case, no letterspacing: uppercase+tracking split
              Devanagari matras in the Nepali locale (PR #359 review). */}
          <p className="mt-2 text-lg text-foreground/70 transition-colors group-hover:text-foreground">
            {label}
          </p>
          {detail && <p className="mt-1 text-base tabular-nums text-foreground/60">{detail}</p>}
        </Link>
      ))}
    </div>
    {/* Where the figures come from and how complete they are. */}
    <div className="layout-container mt-8">
      <Link
        to="/data-quality/"
        className="group inline-flex items-center gap-2 text-base font-semibold text-primary hover:text-accent"
      >
        {t("home.figures.coverageLink")}
        <ArrowRight aria-hidden="true" className="h-4 w-4 transition-transform group-hover:translate-x-1" />
      </Link>
    </div>
    </section>
  );
}

// `value` arrives in English ("Rs 2.72 Kharab", "23.12 Lakh"); it is split
// and counted in English digits, then drawn in the reader's language.
function FigureValue({ value, language }: Readonly<{ value: string; language?: string }>) {
  // Finish pop: when the count-up lands, the figure does a brief settle-pop
  // (scale + brightness, .animate-stat-pop in index.css). onEnd only ever
  // fires when the animation actually ran, so static renders never pop.
  const [popped, setPopped] = useState(false);

  // Split the formatted figure into constant-prefix / number / constant-suffix
  // so currency figures spin too: "Rs 1.91 Kharab" animates 0.00 -> 1.91 with
  // the "Rs " and " Kharab" held steady. Placeholders with no digits ("—")
  // fall through and render as-is.
  const match = /^(\D*?)(\d[\d,]*(?:\.\d+)?)(\D*)$/.exec(value);
  if (!match) {
    return <>{localiseNumber(value, language)}</>;
  }
  const [, prefix, figure, suffix] = match;
  const numericValue = Number(figure.replace(/,/g, ""));
  const decimals = figure.includes(".") ? figure.split(".")[1].length : 0;

  if (!Number.isFinite(numericValue)) {
    return <>{localiseNumber(value, language)}</>;
  }

  // `display={value}` keeps the pre-animation text byte-identical to what the
  // API gave us, rather than re-deriving the grouping from the number.
  return (
    <span className={cn(popped && "animate-stat-pop")}>
      <AnimatedCount
        end={numericValue}
        display={localiseNumber(value, language)}
        duration={0.9}
        decimals={decimals}
        prefix={prefix || undefined}
        suffix={suffix || undefined}
        onEnd={() => setPopped(true)}
        language={language}
      />
    </span>
  );
}
