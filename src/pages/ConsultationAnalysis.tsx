import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { Seo } from "@/components/Seo";
import { ConsultationNav } from "@/components/consultations/ConsultationNav";
import {
  Cells,
  ClauseMap,
  DrillContent,
  FlowChart,
  GroupScores,
  Legend,
  Remaining,
  ScoreRows,
} from "@/components/consultations/analysis/AnalysisViews";
import { problemCell, topScoringCategories, type Fmt } from "@/components/consultations/analysis/format";
import { DrillProvider } from "@/components/consultations/analysis/DrillTip";
import { MessageSquare } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  analysisPath,
  consultationPath,
  DEFAULT_WEIGHTS,
  loadAnalysis,
  solutionScore,
  tally,
  type ScoreWeights,
} from "@/lib/consultations/analysis";
import { shareImageForPath } from "@/lib/consultations/share-cards";
import { consultationsApi } from "@/services/consultations-api";
import type { TopicStatus } from "@/types/consultation-analysis";
import { SITE_URL } from "@/utils/seo";
import { toNepaliDigits } from "@/utils/name-summary";
import "@/i18n/lazy/consultations";

const PARTIAL_WEIGHTS = [0.25, 0.5, 0.75];
const WORSE_WEIGHTS = [0, -1];

/**
 * /consultations/:slug/jawafdehi-analysis — Jawafdehi's analysis of a draft under
 * consultation: how many of the problems people face it solves, seen five ways.
 * The draft page and this one link to each other (ConsultationNav).
 */
export default function ConsultationAnalysis() {
  const { slug = "" } = useParams();
  const { t, i18n } = useTranslation();
  const isNe = i18n.language !== "en";
  const [weights, setWeights] = useState<ScoreWeights>(DEFAULT_WEIGHTS);

  const analysisQuery = useQuery({
    queryKey: ["consultation-analysis", slug],
    queryFn: () => loadAnalysis(slug),
    enabled: Boolean(slug),
    staleTime: Infinity,
  });
  // Same key as the draft page, so moving between the two pages does not refetch.
  const consultationQuery = useQuery({
    queryKey: ["consultation", slug],
    queryFn: () => consultationsApi.get(slug),
    enabled: Boolean(slug),
  });
  const analysis = analysisQuery.data;
  const consultation = consultationQuery.data;

  const fmt = useMemo<Fmt>(() => {
    const num = (n: number) => (isNe ? toNepaliDigits(n) : String(n));
    const cats = new Map((analysis?.categories ?? []).map((c) => [c.code, isNe ? c.name_ne : c.name_en]));
    return {
      num,
      pct: (x) => `${num(Math.round(x * 100))}%`,
      category: (code) => cats.get(code) ?? code,
      group: (i) => {
        const g = analysis?.groups[i];
        return g ? (isNe ? g.name_ne : g.name_en) : "";
      },
      outcome: (o: TopicStatus) => t(`consultations.analysis.outcomes.${o}`),
      problems: (n) => t("consultations.analysis.problemCount", { count: n, n: num(n) }),
    };
  }, [analysis, isNe, t]);

  const render = useCallback(
    (id: string) => (analysis ? <DrillContent id={id} analysis={analysis} fmt={fmt} /> : null),
    [analysis, fmt],
  );

  if (analysisQuery.isLoading) {
    return (
      <main className="layout-container space-y-4 py-10">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  if (analysisQuery.error || !analysis) {
    return (
      <main className="layout-container py-10">
        <EmptyState
          kind={analysisQuery.error ? "couldNotLoad" : "notFound"}
          headingLevel="h1"
          title={analysisQuery.error ? t("consultations.analysis.loadFailed") : t("consultations.analysis.notFound")}
        />
      </main>
    );
  }

  const all = tally(analysis.problems.map((p) => p.outcome));
  const draftTitle = consultation ? (!isNe && consultation.title_en) || consultation.title_ne : "";
  const { top, bottom } = topScoringCategories(analysis, weights);
  const linked = new Set(analysis.clauses.flatMap((c) => c.problems));
  const unlinked = analysis.problems.filter((p) => !linked.has(p.code)).length;
  const n = fmt.num;

  const weightGroup = (label: string, key: keyof ScoreWeights, options: number[]) => (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <span id={`w-${key}`}>{label}</span>
      <div role="group" aria-labelledby={`w-${key}`} className="inline-flex overflow-hidden rounded-md border border-border">
        {options.map((v) => {
          const on = weights[key] === v;
          return (
            <button
              key={v}
              type="button"
              aria-pressed={on}
              onClick={() => setWeights((w) => ({ ...w, [key]: v }))}
              className={
                "px-2.5 py-0.5 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
                (on ? "bg-primary font-semibold text-primary-foreground" : "bg-background hover:bg-muted")
              }
            >
              {v < 0 ? "−" : ""}
              {n(Math.abs(v)).replace(/^0\./, isNe ? "०." : "0.")}
            </button>
          );
        })}
      </div>
    </div>
  );

  const section = (id: string, lens: string, title: string, intro: string, body: ReactNode, read?: string) => (
    <section id={id} className="scroll-mt-20 border-t border-border py-10">
      <div className="layout-container max-w-5xl space-y-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{lens}</p>
          <h2 className="text-xl font-semibold leading-snug md:text-2xl">{title}</h2>
          <p className="max-w-3xl text-[15px] leading-7 text-muted-foreground">{intro}</p>
        </div>
        {body}
        {read && <p className="max-w-3xl border-l-2 border-primary pl-3 font-medium">{read}</p>}
      </div>
    </section>
  );

  const L = (k: string, o?: Record<string, unknown>) => t(`consultations.analysis.${k}`, o);

  return (
    <DrillProvider render={render} closeHint={L("closeHint")}>
      <main className="bg-background pb-16">
        <Seo
          title={`${L("eyebrow")}${draftTitle ? `: ${draftTitle}` : ""} — Jawafdehi`}
          description={L("seoDescription")}
          canonicalUrl={`${SITE_URL}${analysisPath(slug)}`}
          language={i18n.language}
          {...shareImageForPath(analysisPath(slug))}
        />

        <header className="border-b border-border bg-muted/30">
          <div className="layout-container max-w-5xl space-y-5 py-8 md:py-12">
            <ConsultationNav slug={slug} current="analysis" />
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                {L("eyebrow")}
                {draftTitle && (
                  <>
                    {" · "}
                    <Link to={consultationPath(slug)} className="underline-offset-2 hover:underline">
                      {draftTitle}
                    </Link>
                  </>
                )}
              </p>
              <h1 className="text-2xl font-semibold leading-tight md:text-3xl">{L("title")}</h1>
              <p className="max-w-3xl text-[15px] leading-7 text-muted-foreground">
                {L("intro", { problems: n(analysis.problems.length), categories: n(analysis.categories.length) })}
                {L("contentInNepali") && ` ${L("contentInNepali")}`}
              </p>
            </div>

            <div className="grid gap-5 rounded-xl border border-border bg-background p-5 md:grid-cols-[auto_minmax(0,1fr)] md:items-center">
              <p className="text-6xl font-bold leading-none tabular-nums text-primary">
                {fmt.pct(solutionScore(all, weights))}
                <span className="mt-2 block text-sm font-semibold text-muted-foreground">{L("scoreLabel")}</span>
              </p>
              <div className="grid min-w-0 gap-3">
                <p>
                  {L("scoreSummary", {
                    total: n(analysis.problems.length),
                    solved: n(all.solved),
                    partial: n(all.partial),
                    untouched: n(all.untouched),
                    worse: n(all.worse),
                  })}
                </p>
                <Cells items={analysis.problems.map((p) => problemCell(p, fmt))} size="sm" />
                <Legend fmt={fmt} />
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  {weightGroup(L("weightPartial"), "partial", PARTIAL_WEIGHTS)}
                  {weightGroup(L("weightWorse"), "worse", WORSE_WEIGHTS)}
                </div>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">{L("hint")}</p>
          </div>
        </header>

        {section(
          "lens-score",
          L("lens1.eyebrow"),
          L("lens1.title"),
          L("lens1.intro"),
          <ScoreRows analysis={analysis} weights={weights} fmt={fmt} />,
          L("lens1.read", {
            top: fmt.category(top.code),
            topScore: fmt.pct(top.score),
            bottom: fmt.category(bottom.code),
            bottomScore: fmt.pct(bottom.score),
          }),
        )}
        {section(
          "lens-flow",
          L("lens2.eyebrow"),
          L("lens2.title", { n: n(analysis.problems.length) }),
          L("lens2.intro"),
          <FlowChart analysis={analysis} fmt={fmt} />,
        )}
        {section(
          "lens-map",
          L("lens3.eyebrow"),
          L("lens3.title"),
          L("lens3.intro"),
          <ClauseMap analysis={analysis} fmt={fmt} labels={{ clauses: L("lens3.clauses"), problems: L("lens3.problems") }} />,
          L("lens3.read", { unlinked: n(unlinked), total: n(analysis.problems.length) }),
        )}
        {section(
          "lens-people",
          L("lens4.eyebrow"),
          L("lens4.title"),
          L("lens4.intro", { n: n(analysis.topics.length) }),
          <GroupScores
            analysis={analysis}
            weights={weights}
            fmt={fmt}
            summary={(have, total, count) => L("lens4.summary", { have: n(have), total: n(total), n: n(count) })}
          />,
        )}
        {section("lens-left", L("lens5.eyebrow"), L("lens5.title"), L("lens5.intro"), <Remaining analysis={analysis} fmt={fmt} />)}

        <section className="border-t border-border py-10">
          <div className="layout-container max-w-5xl space-y-6">
            <div className="grid gap-4 rounded-xl border border-border bg-muted/30 p-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
              <div className="space-y-1.5">
                <h2 className="text-xl font-semibold">{L("feedbackTitle")}</h2>
                <p className="text-[15px] leading-7 text-muted-foreground">{L("feedbackBody")}</p>
              </div>
              <Button asChild size="lg">
                <Link to={consultationPath(slug)}>
                  <MessageSquare className="mr-2 h-4 w-4" aria-hidden="true" />
                  {L("feedbackCta")}
                </Link>
              </Button>
            </div>
            <div className="max-w-3xl space-y-2 text-sm text-muted-foreground">
              <h2 className="font-semibold text-foreground">{L("method")}</h2>
              {analysis.caveats_ne.map((c) => (
                <p key={c}>{c}</p>
              ))}
              <p>{analysis.sources_ne}</p>
              <p>
                {L("disclaimer")} {L("updated", { date: analysis.updated })}
              </p>
            </div>
          </div>
        </section>
      </main>
    </DrillProvider>
  );
}
