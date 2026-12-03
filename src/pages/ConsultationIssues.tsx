import {
  forwardRef,
  useEffect,
  useMemo,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
} from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { Seo } from "@/components/Seo";
import { CommentForm } from "@/components/consultations/CommentForm";
import { ConsultationNav } from "@/components/consultations/ConsultationNav";
import { Swatch } from "@/components/consultations/analysis/AnalysisViews";
import { Plus } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { usePublicUser } from "@/hooks/use-public-user";
import { analysisPath, consultationPath, issuesPath, loadAnalysis, OUTCOMES, tally } from "@/lib/consultations/analysis";
import { clauseAnchor, filterProblems, unmatchedIssues, type OutcomeFilter } from "@/lib/consultations/issues";
import { sectionDomId } from "@/lib/consultations/section-tree";
import { shareImageForPath } from "@/lib/consultations/share-cards";
import { consultationsApi } from "@/services/consultations-api";
import type { ConsultationComment } from "@/types/consultation";
import type { AnalysisProblem } from "@/types/consultation-analysis";
import { SITE_URL } from "@/utils/seo";
import { toNepaliDigits } from "@/utils/name-summary";
import "@/i18n/lazy/consultations";

const SUBMIT_ID = "add-an-issue";

type InPageLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { id: string };

/**
 * A link to an element on this page. index.html sets <base href="/">, so a bare
 * href="#id" resolves to "/#id" and leaves the page; this one carries the page's
 * own path (copy-link and new-tab still work) and on click scrolls in place,
 * even when the hash is already the same.
 */
const InPageLink = forwardRef<HTMLAnchorElement, InPageLinkProps>(function InPageLink(
  { id, onClick, children, ...rest },
  ref,
) {
  const location = useLocation();
  const navigate = useNavigate();
  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    // Let new-tab / copy-link gestures through: the href already points here.
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    navigate({ hash: id }, { replace: true });
  };
  return (
    <a ref={ref} {...rest} href={`${location.pathname}#${id}`} onClick={handleClick}>
      {children}
    </a>
  );
});

/**
 * /consultations/:slug/issues — the problems people face, as a list: what the draft
 * does to each (from Jawafdehi's analysis), and the issues the public adds (R12, R13).
 */
export default function ConsultationIssues() {
  const { slug = "" } = useParams();
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const queryClient = useQueryClient();
  const isNe = i18n.language !== "en";
  const { user, token, signOut } = usePublicUser();
  const [outcome, setOutcome] = useState<OutcomeFilter>("all");
  const [query, setQuery] = useState("");

  const analysisQuery = useQuery({
    queryKey: ["consultation-analysis", slug],
    queryFn: () => loadAnalysis(slug),
    enabled: Boolean(slug),
    staleTime: Infinity,
  });
  // Same key as the draft page, so moving between the pages does not refetch.
  const consultationQuery = useQuery({
    queryKey: ["consultation", slug],
    queryFn: () => consultationsApi.get(slug),
    enabled: Boolean(slug),
  });
  const issuesQuery = useQuery({
    queryKey: ["consultation-issues", slug, user?.sub ?? "anon"],
    queryFn: async () => consultationsApi.comments(slug, undefined, user ? await token() : null, "issue"),
    enabled: Boolean(slug),
  });
  const analysis = analysisQuery.data;
  const consultation = consultationQuery.data;

  const L = (k: string, o?: Record<string, unknown>) => t(`consultations.issues.${k}`, o);
  const n = (x: number) => (isNe ? toNepaliDigits(x) : String(x));

  const categoryName = (code: string) => {
    if (code === "other") return L("form.categoryOther");
    const c = analysis?.categories.find((x) => x.code === code);
    return c ? (isNe ? c.name_ne : c.name_en) : code;
  };

  const anchors = useMemo(() => new Set((consultation?.sections ?? []).map((s) => s.anchor)), [consultation?.sections]);
  const clausesOf = useMemo(() => {
    const by = new Map<string, NonNullable<typeof analysis>["clauses"]>();
    for (const c of analysis?.clauses ?? []) for (const p of c.problems) by.set(p, [...(by.get(p) ?? []), c]);
    return by;
  }, [analysis]);

  // Arriving with a deep link (#NRN-12) scrolls to its issue once the list is
  // there. Only on arrival at a page (a new pathname: React Router reuses this
  // component across consultations); clicks within it scroll themselves
  // (InPageLink), and only change the hash, so they never land here twice.
  const scrolledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!analysis || scrolledFor.current === location.pathname) return;
    scrolledFor.current = location.pathname;
    let id = location.hash.replace(/^#/, "");
    try {
      id = decodeURIComponent(id);
    } catch {
      // A malformed escape (#%): keep the fragment as typed, never crash the page.
    }
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [analysis, location.pathname, location.hash]);

  if (analysisQuery.isLoading) {
    return (
      <main className="layout-container space-y-4 py-10">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-24 w-full" />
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
          title={analysisQuery.error ? L("loadFailed") : L("notFound")}
        />
      </main>
    );
  }

  const draftTitle = consultation ? (!isNe && consultation.title_en) || consultation.title_ne : "";
  const raisedBy = consultation?.issue_counts ?? {};
  const all = tally(analysis.problems.map((p) => p.outcome));
  const shown = filterProblems(analysis.problems, outcome, query);
  const publicIssues = unmatchedIssues(issuesQuery.data ?? []);
  const accepting = consultation?.status === "open";
  const categories = analysis.categories.map((c) => ({ code: c.code, label: isNe ? c.name_ne : c.name_en }));
  const outcomeLabel = (o: OutcomeFilter) => (o === "all" ? L("filterAll") : t(`consultations.analysis.outcomes.${o}`));
  const count = (o: OutcomeFilter) => (o === "all" ? analysis.problems.length : all[o]);

  const countryName = (code: string) => {
    if (!code) return "";
    try {
      return new Intl.DisplayNames([isNe ? "ne" : "en"], { type: "region" }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  const byline = (c: ConsultationComment) => {
    const country = countryName(c.country);
    if (c.anonymous) return country ? t("consultations.anonymousFrom", { country }) : t("consultations.anonymous");
    return [c.display_name, country].filter(Boolean).join(", ");
  };

  const problemCard = (p: AnalysisProblem) => {
    const clauses = clausesOf.get(p.code) ?? [];
    const raised = raisedBy[p.code] ?? 0;
    return (
      <li key={p.code} id={p.code} className="scroll-mt-20 rounded-lg border border-border bg-background p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="font-semibold leading-snug">
            <InPageLink id={p.code} className="mr-2 font-mono text-xs text-muted-foreground hover:underline">
              {p.code}
            </InPageLink>
            {p.name}
          </h3>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-0.5 text-xs font-medium">
            <Swatch outcome={p.outcome} />
            {t(`consultations.analysis.outcomes.${p.outcome}`)}
          </span>
        </div>
        <dl className="mt-3 space-y-2 text-sm">
          <div>
            <dt className="font-medium">{L("whatTheDraftDoes")}</dt>
            <dd className="text-muted-foreground">{p.impact}</dd>
          </div>
          {p.suggestion && (
            <div>
              <dt className="font-medium">{L("ourSuggestion")}</dt>
              <dd className="text-muted-foreground">{p.suggestion}</dd>
            </div>
          )}
          {clauses.length > 0 && (
            <div>
              <dt className="font-medium">{L("clauses")}</dt>
              <dd>
                <ul className="flex flex-wrap gap-x-3 gap-y-1">
                  {clauses.map((c) => {
                    const anchor = clauseAnchor(c, anchors);
                    const to = `${consultationPath(slug)}${anchor ? `#${sectionDomId(anchor)}` : ""}`;
                    return (
                      <li key={c.code}>
                        <Link to={to} className="text-primary underline-offset-2 hover:underline">
                          {L("clauseRef", { draft: c.section.split("—")[0].trim(), act: c.act, label: c.label })}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </dd>
            </div>
          )}
        </dl>
        {raised > 0 && <p className="mt-3 text-xs font-medium text-primary">{L("raisedBy", { count: raised, n: n(raised) })}</p>}
      </li>
    );
  };

  return (
    <main className="bg-background pb-16">
      <Seo
        title={`${L("title")}${draftTitle ? `: ${draftTitle}` : ""} — Jawafdehi`}
        description={L("seoDescription")}
        canonicalUrl={`${SITE_URL}${issuesPath(slug)}`}
        language={i18n.language}
        {...shareImageForPath(issuesPath(slug))}
      />

      <header className="border-b border-border bg-muted/30">
        <div className="layout-container max-w-5xl space-y-5 py-8 md:py-12">
          <ConsultationNav slug={slug} current="issues" />
          <div className="space-y-2">
            {draftTitle && (
              <p className="text-sm text-muted-foreground">
                <Link to={consultationPath(slug)} className="underline-offset-2 hover:underline">
                  {draftTitle}
                </Link>
              </p>
            )}
            <h1 className="text-2xl font-semibold leading-tight md:text-3xl">{L("title")}</h1>
            <p className="max-w-3xl text-[15px] leading-7 text-muted-foreground">
              {L("intro", {
                problems: n(analysis.problems.length),
                categories: n(analysis.categories.length),
                solved: n(all.solved),
                partial: n(all.partial),
              })}{" "}
              <Link to={analysisPath(slug)} className="text-primary underline-offset-2 hover:underline">
                {L("seeAnalysis")}
              </Link>
            </p>
          </div>
          <Button asChild size="lg">
            <InPageLink id={SUBMIT_ID}>
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              {L("addCta")}
            </InPageLink>
          </Button>
        </div>
      </header>

      <section className="layout-container max-w-5xl space-y-4 py-6" aria-label={L("filterLabel")}>
        <div role="group" aria-label={L("filterLabel")} className="flex flex-wrap gap-2">
          {(["all", ...OUTCOMES] as OutcomeFilter[]).map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={outcome === o}
              onClick={() => setOutcome(o)}
              className={
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
                (outcome === o ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted")
              }
            >
              {o !== "all" && <Swatch outcome={o} />}
              {outcomeLabel(o)} ({n(count(o))})
            </button>
          ))}
        </div>
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={L("searchPlaceholder")}
          aria-label={L("searchPlaceholder")}
          className="max-w-md"
        />
      </section>

      <div className="layout-container max-w-5xl space-y-8">
        {shown.length === 0 && <p className="text-sm text-muted-foreground">{L("noMatch")}</p>}
        {analysis.categories.map((cat) => {
          const items = shown.filter((p) => p.category === cat.code);
          if (items.length === 0) return null;
          return (
            <section key={cat.code} aria-labelledby={`cat-${cat.code}`} className="space-y-3">
              <h2 id={`cat-${cat.code}`} className="text-lg font-semibold">
                {categoryName(cat.code)}{" "}
                <span className="text-sm font-normal text-muted-foreground">({n(items.length)})</span>
              </h2>
              <ul className="space-y-3">{items.map(problemCard)}</ul>
            </section>
          );
        })}
      </div>

      <section aria-labelledby="public-issues" className="layout-container max-w-5xl space-y-4 border-t border-border py-10 mt-10">
        <div className="space-y-1.5">
          <h2 id="public-issues" className="text-xl font-semibold">
            {L("publicTitle")}
          </h2>
          <p className="max-w-3xl text-[15px] leading-7 text-muted-foreground">{L("publicIntro")}</p>
        </div>
        <ul className="space-y-3" aria-busy={issuesQuery.isLoading}>
          {/* "None yet" only when the list actually loaded; a failure says so. */}
          {issuesQuery.isError && (
            <li role="alert" className="space-y-2 rounded-md border border-destructive/40 p-4 text-sm">
              <p>{L("publicFailed")}</p>
              <Button type="button" size="sm" variant="outline" onClick={() => void issuesQuery.refetch()}>
                {t("consultations.admin.retry")}
              </Button>
            </li>
          )}
          {issuesQuery.isSuccess && publicIssues.length === 0 && (
            <li className="text-sm text-muted-foreground">{L("publicEmpty")}</li>
          )}
          {publicIssues.map((c) => (
            <li key={c.id} className="rounded-lg border border-border p-4 text-sm" data-testid="public-issue">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {byline(c)}
                  {c.category && <> · {categoryName(c.category)}</>}
                  {c.affected && <> · {t(`consultations.issues.affected.${c.affected}`)}</>}
                </span>
                {c.mine && c.status !== "approved" && (
                  <span className="rounded-full bg-muted px-2 py-0.5">
                    {c.status === "pending" ? t("consultations.awaitingReview") : t("consultations.rejected")}
                  </span>
                )}
              </div>
              <h3 className="mt-2 font-semibold">{c.title}</h3>
              <p className="mt-1 whitespace-pre-line">{c.suggestion}</p>
              {c.justification && (
                <p className="mt-2 whitespace-pre-line text-muted-foreground">
                  <span className="font-medium">{L("form.justificationShort")}: </span>
                  {c.justification}
                </p>
              )}
              {c.problem_code && (
                <p className="mt-2 text-xs">
                  <InPageLink id={c.problem_code} className="text-primary hover:underline">
                    {L("matched", { code: c.problem_code })}
                  </InPageLink>
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section id={SUBMIT_ID} aria-labelledby={`${SUBMIT_ID}-h`} className="layout-container max-w-2xl scroll-mt-20 space-y-4">
        <div className="space-y-1.5">
          <h2 id={`${SUBMIT_ID}-h`} className="text-xl font-semibold">
            {L("addTitle")}
          </h2>
          <p className="text-[15px] leading-7 text-muted-foreground">{L("addIntro")}</p>
          <p className="text-xs text-muted-foreground">{t("consultations.moderationPolicy")}</p>
        </div>
        {consultation && !accepting && <p className="text-sm text-muted-foreground">{t("consultations.form.closed")}</p>}
        {accepting && (
          <div className="space-y-3 rounded-xl border border-border p-5">
            {user && (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{t("consultations.signedInAs", { name: user.name || "—" })}</span>
                <button type="button" onClick={() => void signOut()} className="text-primary hover:underline">
                  {t("consultations.signOut")}
                </button>
              </div>
            )}
            <CommentForm
              slug={slug}
              section={null}
              kind="issue"
              categories={categories}
              returnPath={`${issuesPath(slug)}#${SUBMIT_ID}`}
              user={user}
              allowSignedOut={Boolean(consultation?.allow_signed_out_comments)}
              getToken={token}
              onSubmitted={() => void queryClient.invalidateQueries({ queryKey: ["consultation-issues", slug] })}
            />
          </div>
        )}
      </section>
    </main>
  );
}
