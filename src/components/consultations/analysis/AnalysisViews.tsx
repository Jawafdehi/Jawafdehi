import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { byOutcome, flowLayout, OUTCOMES, solutionScore, tally, type ScoreWeights } from "@/lib/consultations/analysis";
import { cn } from "@/lib/utils";
import type { AnalysisProblem, ConsultationAnalysis, Outcome, TopicStatus } from "@/types/consultation-analysis";

import { useDrill } from "./drill-context";
import { OUTCOME_FILL, OUTCOME_STROKE, problemCell, type Cell, type Fmt } from "./format";

export function Swatch({ outcome, className }: Readonly<{ outcome: TopicStatus; className?: string }>) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block h-3 w-3 shrink-0 rounded-[3px]", className)}
      style={{ background: OUTCOME_FILL[outcome] }}
    />
  );
}

export function Legend({ fmt }: Readonly<{ fmt: Fmt }>) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
      {OUTCOMES.map((o) => (
        <li key={o} className="inline-flex items-center gap-1.5">
          <Swatch outcome={o} />
          {fmt.outcome(o)}
        </li>
      ))}
    </ul>
  );
}

/** One square per item, best outcome first; each opens the drill-down panel. */
export function Cells({ items, size = "md" }: Readonly<{ items: Cell[]; size?: "sm" | "md" }>) {
  const { bind, activeId } = useDrill();
  const box = size === "sm" ? "h-3.5 w-3.5" : "h-[18px] w-[18px]";
  return (
    <div className="flex flex-wrap gap-[3px]">
      {byOutcome(items).map((c) => (
        <button
          key={c.id}
          type="button"
          {...bind(c.id, c.label)}
          className={cn(
            box,
            "rounded-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
            activeId === c.id && "ring-2 ring-foreground ring-offset-1",
          )}
          style={{ background: OUTCOME_FILL[c.outcome] }}
        />
      ))}
    </div>
  );
}

/* Lens 1 — score by category. */
export function ScoreRows({ analysis, weights, fmt }: Readonly<{ analysis: ConsultationAnalysis; weights: ScoreWeights; fmt: Fmt }>) {
  const rows = useMemo(
    () =>
      analysis.categories
        .map((c) => {
          const list = analysis.problems.filter((p) => p.category === c.code);
          return { code: c.code, list, score: solutionScore(tally(list.map((p) => p.outcome)), weights) };
        })
        .filter((r) => r.list.length)
        .sort((a, b) => b.score - a.score),
    [analysis, weights],
  );
  return (
    <ul className="grid gap-2">
      {rows.map((r) => (
        <li
          key={r.code}
          className="grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-background px-3 py-2.5 md:grid-cols-[15rem_minmax(0,1fr)_4rem]"
        >
          <div className="text-sm leading-5">
            <span className="mr-1.5 font-mono text-xs text-muted-foreground">{r.code}</span>
            {fmt.category(r.code)}
            <span className="block text-xs text-muted-foreground">{fmt.problems(r.list.length)}</span>
          </div>
          <div className="col-span-2 row-start-2 md:col-span-1 md:row-start-auto">
            <Cells items={r.list.map((p) => problemCell(p, fmt))} />
            <div className="mt-1.5 h-1 overflow-hidden rounded bg-muted">
              <div className="h-full bg-primary" style={{ width: `${Math.max(0, r.score) * 100}%` }} />
            </div>
          </div>
          <div className="text-right text-xl font-semibold tabular-nums">{fmt.pct(r.score)}</div>
        </li>
      ))}
    </ul>
  );
}

/* Lens 2 — flow from category to outcome. */
export function FlowChart({ analysis, fmt }: Readonly<{ analysis: ConsultationAnalysis; fmt: Fmt }>) {
  const { bind, activeId } = useDrill();
  const layout = useMemo(() => flowLayout(analysis.problems, analysis.categories.map((c) => c.code)), [analysis]);
  const W = 900;
  const xL = 300;
  const xR = 620;
  const nw = 12;
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-background">
      <svg viewBox={`0 0 ${W} ${layout.height}`} className="w-full min-w-[680px]" role="group">
        {layout.bands.map((b) => {
          const a = xL + nw;
          const m = (a + xR) / 2;
          const id = `flow:${b.category}:${b.outcome}`;
          const d = `M${a},${b.y0} C${m},${b.y0} ${m},${b.y1} ${xR},${b.y1} L${xR},${b.y1 + b.height} C${m},${b.y1 + b.height} ${m},${b.y0 + b.height} ${a},${b.y0 + b.height} Z`;
          return (
            <path
              key={id}
              d={d}
              {...bind(id, `${fmt.category(b.category)} → ${fmt.outcome(b.outcome)}: ${fmt.problems(b.count)}`)}
              className="cursor-pointer outline-none transition-opacity focus-visible:opacity-90"
              style={{ fill: OUTCOME_STROKE[b.outcome], opacity: activeId === id ? 0.9 : 0.5 }}
            />
          );
        })}
        {layout.categories.map((n) => (
          <g key={n.id}>
            <rect x={xL} y={n.y} width={nw} height={n.height} rx={2} style={{ fill: "hsl(var(--foreground))" }} />
            <text x={xL - 10} y={n.y + n.height / 2 + 5} textAnchor="end" fontSize={14} style={{ fill: "hsl(var(--foreground))" }}>
              {fmt.category(n.id)} ({fmt.num(n.count)})
            </text>
          </g>
        ))}
        {layout.outcomes.map((n) => (
          <g key={n.id}>
            <rect x={xR} y={n.y} width={nw} height={Math.max(n.height, 2)} rx={2} style={{ fill: OUTCOME_STROKE[n.id as Outcome] }} />
            <text x={xR + nw + 10} y={n.y + n.height / 2 + 6} fontSize={16} fontWeight={700} style={{ fill: "hsl(var(--foreground))" }}>
              {fmt.outcome(n.id as Outcome)} {fmt.num(n.count)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/* Lens 3 — which clause touches which problem. */
type Focus = { clause: string } | { problem: string } | null;

export function ClauseMap({ analysis, fmt, labels }: Readonly<{ analysis: ConsultationAnalysis; fmt: Fmt; labels: { clauses: string; problems: string } }>) {
  const { bind } = useDrill();
  const [focus, setFocus] = useState<Focus>(null);
  const W = 980;
  const rowR = 16;
  const gapR = 16;
  const rowL = 26;
  const gapL = 20;
  const xL = 300;
  const xR = 640;
  const top = 34;

  const geo = useMemo(() => {
    const cats = analysis.categories.map((c) => c.code).filter((c) => analysis.problems.some((p) => p.category === c));
    const hR = analysis.problems.length * rowR + gapR * Math.max(0, cats.length - 1);
    const acts: string[] = [];
    for (const c of analysis.clauses) if (!acts.includes(c.act)) acts.push(c.act);
    const hL = analysis.clauses.length * rowL + gapL * Math.max(0, acts.length - 1);
    const tall = Math.max(hR, hL);
    const py = new Map<string, number>();
    const catY: { code: string; y: number }[] = [];
    let y = top + (tall - hR) / 2;
    for (const c of cats) {
      catY.push({ code: c, y });
      for (const p of analysis.problems.filter((x) => x.category === c)) {
        py.set(p.code, y + rowR / 2);
        y += rowR;
      }
      y += gapR;
    }
    const cy = new Map<string, number>();
    y = top + (tall - hL) / 2;
    let last: string | null = null;
    for (const c of analysis.clauses) {
      if (last && c.act !== last) y += gapL;
      last = c.act;
      cy.set(c.code, y + rowL / 2);
      y += rowL;
    }
    return { py, cy, catY, height: tall + top + 16 };
  }, [analysis]);

  const byCode = useMemo(() => new Map(analysis.problems.map((p) => [p.code, p])), [analysis]);
  const linked = useMemo(() => new Set(analysis.clauses.flatMap((c) => c.problems)), [analysis]);

  const onClause = (code: string) => (focus && "clause" in focus && focus.clause === code ? null : { clause: code });
  const onProblem = (code: string) => (focus && "problem" in focus && focus.problem === code ? null : { problem: code });
  const lineOn = (clause: string, problem: string) =>
    !focus || ("clause" in focus ? focus.clause === clause : focus.problem === problem);
  const clauseOn = (code: string) =>
    !focus || ("clause" in focus ? focus.clause === code : analysis.clauses.find((c) => c.code === code)?.problems.includes(focus.problem));
  const problemOn = (code: string) =>
    !focus || ("problem" in focus ? focus.problem === code : analysis.clauses.find((c) => c.code === focus.clause)?.problems.includes(code));

  const ink = { fill: "hsl(var(--foreground))" };
  const muted = { fill: "hsl(var(--muted-foreground))" };

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-background">
      <svg viewBox={`0 0 ${W} ${geo.height}`} className="w-full min-w-[760px]" role="group" onClick={() => setFocus(null)}>
        <text x={xL} y={18} textAnchor="end" fontSize={13} fontWeight={600} style={muted}>
          {labels.clauses}
        </text>
        <text x={xR} y={18} fontSize={13} fontWeight={600} style={muted}>
          {labels.problems}
        </text>
        <g>
          {analysis.clauses.flatMap((c) =>
            c.problems
              .filter((code) => byCode.has(code))
              .map((code) => {
                const y0 = geo.cy.get(c.code)!;
                const y1 = geo.py.get(code)!;
                const m = (xL + xR) / 2;
                const on = lineOn(c.code, code);
                return (
                  <path
                    key={`${c.code}-${code}`}
                    d={`M${xL + 6},${y0} C${m},${y0} ${m},${y1} ${xR - 6},${y1}`}
                    fill="none"
                    strokeWidth={focus && on ? 2.2 : 1.4}
                    style={{ stroke: OUTCOME_STROKE[byCode.get(code)!.outcome], opacity: focus ? (on ? 0.95 : 0.06) : 0.45 }}
                  />
                );
              }),
          )}
        </g>
        {geo.catY.map(({ code, y }) => (
          <text key={code} x={W - 4} y={y + 11} textAnchor="end" fontSize={11} style={muted}>
            {code}
          </text>
        ))}
        {analysis.clauses.map((c) => {
          const y = geo.cy.get(c.code)!;
          const on = clauseOn(c.code);
          const b = bind(`clause:${c.code}`, `${c.act} ${c.label}: ${c.verdict}`);
          return (
            <g
              key={c.code}
              {...b}
              className="cursor-pointer outline-none"
              onClick={(e) => {
                e.stopPropagation();
                b.onClick(e);
                setFocus(onClause(c.code));
              }}
            >
              <rect x={0} y={y - rowL / 2} width={xL + 8} height={rowL} fill="transparent" />
              <circle cx={xL} cy={y} r={5} style={{ fill: "hsl(var(--primary))" }} />
              <text x={xL - 12} y={y + 5} textAnchor="end" fontSize={13} fontWeight={focus && on ? 700 : 400} style={{ ...ink, opacity: on ? 1 : 0.35 }}>
                {c.act} · {c.label}
              </text>
            </g>
          );
        })}
        {analysis.problems.map((p) => {
          const y = geo.py.get(p.code)!;
          const on = problemOn(p.code);
          const b = bind(`problem:${p.code}`, `${p.code} ${p.name}: ${fmt.outcome(p.outcome)}`);
          const name = p.name.length > 30 ? `${p.name.slice(0, 29)}…` : p.name;
          return (
            <g
              key={p.code}
              {...b}
              className="cursor-pointer outline-none"
              onClick={(e) => {
                e.stopPropagation();
                b.onClick(e);
                setFocus(onProblem(p.code));
              }}
            >
              <rect x={xR - 8} y={y - rowR / 2} width={W - xR - 40} height={rowR} fill="transparent" />
              <rect x={xR - 5} y={y - 5} width={10} height={10} rx={2} style={{ fill: OUTCOME_FILL[p.outcome] }} />
              <text
                x={xR + 12}
                y={y + 4.5}
                fontSize={12}
                fontWeight={focus && on ? 700 : 400}
                style={{ ...(linked.has(p.code) ? ink : muted), opacity: on ? 1 : 0.35 }}
              >
                {p.code.replace(/^\D+-/, "")} {name}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* Lens 4 — whose problems. A group's problems are the topics it does not already hold. */
export function GroupScores({
  analysis,
  weights,
  fmt,
  summary,
}: Readonly<{ analysis: ConsultationAnalysis; weights: ScoreWeights; fmt: Fmt; summary: (have: number, total: number, n: number) => string }>) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {analysis.groups.map((_, gi) => {
        const items: Cell[] = analysis.topics
          .map((t, ti) => ({ t, ti, status: t.bill[gi] }))
          .filter((x) => x.status !== "has")
          .map((x) => ({
            id: `topic:${x.ti}:${gi}`,
            outcome: x.status as Outcome,
            label: `${x.t.topic}: ${fmt.outcome(x.status)}`,
          }));
        const c = tally(items.map((i) => i.outcome));
        const have = analysis.topics.length - items.length;
        return (
          <div key={gi} className="grid content-start gap-2 rounded-xl border border-border bg-background p-4">
            <p className="font-medium leading-snug">{fmt.group(gi)}</p>
            <p className="text-xs text-muted-foreground">{summary(have, analysis.topics.length, items.length)}</p>
            <p className="text-3xl font-semibold tabular-nums">{fmt.pct(solutionScore(c, weights))}</p>
            <Cells items={items} size="md" />
            <p className="text-xs text-muted-foreground">
              {OUTCOMES.filter((o) => c[o]).map((o, i) => (
                <span key={o} className={cn(o === "worse" && "font-semibold text-danger")}>
                  {i > 0 && " · "}
                  {fmt.num(c[o])} {fmt.outcome(o)}
                </span>
              ))}
            </p>
          </div>
        );
      })}
    </div>
  );
}

/* Lens 5 — what is left. */
export function Remaining({ analysis, fmt }: Readonly<{ analysis: ConsultationAnalysis; fmt: Fmt }>) {
  const { bind } = useDrill();
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {analysis.categories.map((c) => {
        const list = analysis.problems.filter((p) => p.category === c.code && (p.outcome === "untouched" || p.outcome === "worse"));
        if (!list.length) return null;
        return (
          <div key={c.code} className="grid content-start gap-1.5 rounded-xl border border-border bg-background p-4">
            <h3 className="font-semibold">
              {fmt.category(c.code)} <span className="font-mono text-xs text-muted-foreground">{fmt.num(list.length)}</span>
            </h3>
            <ul className="grid gap-0.5 text-sm">
              {byOutcome(list).map((p) => (
                <li key={p.code}>
                  <button
                    type="button"
                    {...bind(`problem:${p.code}`, `${p.code} ${p.name}: ${fmt.outcome(p.outcome)}`)}
                    className={cn(
                      "flex w-full items-baseline gap-2 rounded px-1 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      p.outcome === "worse" && "font-semibold text-danger",
                    )}
                  >
                    <Swatch outcome={p.outcome} className="h-2.5 w-2.5" />
                    <span className="font-mono text-xs text-muted-foreground">{p.code.replace(/^\D+-/, "")}</span>
                    <span>{p.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/* The drill-down panel's contents, by id. */
export function DrillContent({ id, analysis, fmt }: Readonly<{ id: string; analysis: ConsultationAnalysis; fmt: Fmt }>) {
  const { t } = useTranslation();
  const [kind, a, b] = id.split(":");
  const byCode = new Map(analysis.problems.map((p) => [p.code, p]));
  const chip = (o: TopicStatus) => (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
      <Swatch outcome={o} />
      {fmt.outcome(o)}
    </span>
  );
  const problemList = (list: AnalysisProblem[]) => (
    <ul className="grid gap-0.5">
      {list.map((p) => (
        <li key={p.code} className="grid grid-cols-[0.75rem_3.6rem_minmax(0,1fr)] items-baseline gap-1.5">
          <Swatch outcome={p.outcome} className="h-2.5 w-2.5" />
          <span className="font-mono text-xs text-muted-foreground">{p.code}</span>
          <span>{p.name}</span>
        </li>
      ))}
    </ul>
  );
  const kicker = (text: string) => <span className="font-mono text-xs text-muted-foreground">{text}</span>;

  if (kind === "problem") {
    const p = byCode.get(a);
    if (!p) return null;
    const clauses = analysis.clauses.filter((c) => c.problems.includes(p.code));
    return (
      <>
        {kicker(`${p.code} · ${p.category} ${fmt.category(p.category)}`)}
        <span className="font-semibold leading-snug">{p.name}</span>
        {chip(p.outcome)}
        {p.impact && <span>{p.impact}</span>}
        <span className="text-xs text-muted-foreground">
          {clauses.length ? t("consultations.analysis.touchedBy", { list: clauses.map((c) => c.section).join(", ") }) : t("consultations.analysis.noClause")}
        </span>
        {p.suggestion && <span className="text-xs text-muted-foreground">{p.suggestion}</span>}
      </>
    );
  }
  if (kind === "flow") {
    const list = analysis.problems.filter((p) => p.category === a && p.outcome === b);
    return (
      <>
        {kicker(t("consultations.analysis.flowBand", { from: `${a} ${fmt.category(a)}`, to: fmt.outcome(b as Outcome) }))}
        <span className="font-semibold">{fmt.problems(list.length)}</span>
        {problemList(list)}
      </>
    );
  }
  if (kind === "clause") {
    const c = analysis.clauses.find((x) => x.code === a);
    if (!c) return null;
    return (
      <>
        {kicker(`${c.code} · ${t("consultations.analysis.clauseSection", { section: c.section })}`)}
        <span className="font-semibold leading-snug">{c.target}</span>
        <span>{c.summary}</span>
        <span className="text-xs text-muted-foreground">
          {t("consultations.analysis.assessment")}: <b className="text-foreground">{c.verdict}</b>
        </span>
        {problemList(c.problems.map((code) => byCode.get(code)).filter((p): p is AnalysisProblem => Boolean(p)))}
      </>
    );
  }
  if (kind === "topic") {
    const topic = analysis.topics[Number(a)];
    const gi = Number(b);
    if (!topic) return null;
    return (
      <>
        <span className="text-xs text-muted-foreground">{fmt.group(gi)}</span>
        <span className="font-semibold leading-snug">{topic.topic}</span>
        {chip(topic.bill[gi])}
        <span className="text-xs text-muted-foreground">
          {t("consultations.analysis.legalBasis")}: {topic.basis}
        </span>
        {topic.note && <span>{topic.note}</span>}
        <span className="text-xs text-muted-foreground">
          {t("consultations.analysis.afterSuggestions")}: <b className="text-foreground">{fmt.outcome(topic.after[gi])}</b>
          {topic.suggestions && ` · ${t("consultations.analysis.suggestionNumbers", { list: topic.suggestions })}`}
        </span>
      </>
    );
  }
  return null;
}
