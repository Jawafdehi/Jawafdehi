// Jawafdehi's own analysis of a draft under consultation: the problems people
// face, what the draft does to each, and which clause does it. Editorial content,
// shipped as static JSON under src/data/consultation-analyses/ (one file per
// consultation slug), not served by the consultations API.

/** What the draft does to one problem. */
export type Outcome = "solved" | "partial" | "worse" | "untouched";

/** A group's standing on one topic. `has` = the group already holds this right. */
export type TopicStatus = Outcome | "has";

export interface AnalysisCategory {
  code: string;
  name_ne: string;
  name_en: string;
}

export interface AnalysisProblem {
  code: string;
  /** AnalysisCategory.code */
  category: string;
  name: string;
  outcome: Outcome;
  /** What the draft does to this problem. */
  impact: string;
  /** Our suggestion for it, if any. */
  suggestion: string;
}

export interface AnalysisClause {
  code: string;
  /** The draft's own numbering, e.g. "३(७) — १०(१क)". */
  section: string;
  /** Short name of the Act the clause amends. */
  act: string;
  /** Short name of the amended section. */
  label: string;
  /** Full name of the Act and section. */
  target: string;
  summary: string;
  /** Jawafdehi's verdict on the clause. */
  verdict: string;
  /** AnalysisProblem.code values this clause touches directly. */
  problems: string[];
}

export interface AnalysisGroup {
  name_ne: string;
  name_en: string;
}

export interface AnalysisTopic {
  topic: string;
  basis: string;
  note: string;
  /** Our suggestion numbers, as written, e.g. "३, १५". Empty when none. */
  suggestions: string;
  /** One status per AnalysisGroup, in order: the draft as published. */
  bill: TopicStatus[];
  /** The same, with our suggestions adopted. */
  after: TopicStatus[];
}

/** A law the analysis cites, by the short name its clauses and texts use ("श्रम ऐन"). */
export interface AnalysisLaw {
  name_ne: string;
  /** Its page in the Jawafdehi archive (a material IRI); null = not in the archive yet. */
  material: string | null;
}

export interface ConsultationAnalysis {
  slug: string;
  /** YYYY-MM-DD */
  updated: string;
  sources_ne: string;
  categories: AnalysisCategory[];
  problems: AnalysisProblem[];
  clauses: AnalysisClause[];
  /** Short name → law. Absent on older analyses. */
  laws?: Record<string, AnalysisLaw>;
  groups: AnalysisGroup[];
  topics: AnalysisTopic[];
  /** Known gaps in the analysis, shown under the charts. */
  caveats_ne: string[];
}
