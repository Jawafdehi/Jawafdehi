import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { Archive, FileText, Lock, Unlock } from "@/components/icons";
import { getSourceDocumentStats } from "@/services/jds-api";
import { SCOPES, accessCounts, formatAsOf, sharePct, type Scope } from "@/lib/source-documents";
import { formatCount } from "@/utils/number";

function usePct(language: string) {
  // A share that rounds down to 0 but is not empty reads "<0.1%", never "0%".
  return (pct: number, count: number) =>
    pct === 0 && count
      ? `<${formatCount(0.1, undefined, language)}%`
      : `${formatCount(pct, { maximumFractionDigits: 1 }, language)}%`;
}

/** One step of the reader's view: an icon, the figure, what it counts, and a note. */
function Step({
  icon,
  label,
  value,
  share,
  tone = "neutral",
  children,
}: Readonly<{
  icon: ReactNode;
  label: string;
  value: string;
  share?: string;
  tone?: "neutral" | "public" | "private";
  children?: ReactNode;
}>) {
  const ring =
    tone === "public"
      ? "border-success/40 bg-success/5"
      : tone === "private"
        ? "border-tone-amber/50 bg-tone-amber/5"
        : "border-border/70 bg-surface";
  const iconTone =
    tone === "public" ? "text-success-strong" : tone === "private" ? "text-tone-amber" : "text-accent";
  return (
    <li className={`flex flex-col rounded-[20px] border p-5 ${ring}`}>
      <span aria-hidden="true" className={`mb-3 ${iconTone}`}>
        {icon}
      </span>
      <p className="text-[15px] leading-6 text-foreground">{label}</p>
      <p className="mt-2 text-3xl font-medium tabular-nums text-primary">{value}</p>
      {share && <p className="mt-1 text-sm text-muted-foreground">{share}</p>}
      {children && <div className="mt-3 space-y-1.5 text-sm leading-6 text-muted-foreground">{children}</div>}
    </li>
  );
}

/**
 * "Source documents: published only after personal details are redacted".
 * Government bodies publish documents with people's citizenship and bank
 * account numbers in them; we remove those before we publish. The figures are
 * the reader's view: documents in the archive, those with a source file, and
 * of those, how many are public and how many private for now. Pipeline detail
 * (why a file is held, OCR state) stays in the API for staff. Hidden when the
 * API has no snapshot.
 */
export function SourceDocuments() {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const fmtPct = usePct(language);
  const [scope, setScope] = useState<Scope>("published_cases");
  const { data } = useQuery({
    queryKey: ["source-document-stats"],
    queryFn: getSourceDocumentStats,
    staleTime: 10 * 60 * 1000,
  });
  if (!data) return null;
  const block = data.scopes[scope];
  const a = accessCounts(block);
  const n = (v: number) => formatCount(v, undefined, language);
  const asOf = formatAsOf(data.as_of, language);
  const publicPct = sharePct(a.isPublic, a.withFile);
  const privatePct = sharePct(a.isPrivate, a.withFile);
  const totalKey = scope === "archive" ? "archive" : "published_cases";

  return (
    <section className="border-t border-border pt-10" aria-labelledby="source-docs-heading">
      <h2 id="source-docs-heading" className="font-case-section-title">
        {t("dataQuality.sourceDocs.heading")}
      </h2>
      <div className="mt-3 max-w-3xl space-y-2 text-[15px] leading-7 text-foreground">
        <p>{t("dataQuality.sourceDocs.intro")}</p>
        <p>{t("dataQuality.sourceDocs.introOurs")}</p>
      </div>
      {asOf && (
        <p className="mt-3 text-sm text-muted-foreground">{t("dataQuality.sourceDocs.asOf", { date: asOf })}</p>
      )}

      <div role="group" aria-label={t("dataQuality.sourceDocs.scope.label")} className="mt-5 flex flex-wrap gap-2">
        {SCOPES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={scope === s}
            onClick={() => setScope(s)}
            className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
              scope === s ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70"
            }`}
          >
            {t(`dataQuality.sourceDocs.scope.${s}`)}{" "}
            <span className="tabular-nums opacity-80">({n(data.scopes[s].total)})</span>
          </button>
        ))}
      </div>
      {scope === "published_cases" && block.cases !== null && (
        <p className="mt-2 text-sm text-muted-foreground">
          {t("dataQuality.sourceDocs.scope.publishedNote", { cases: n(block.cases) })}
        </p>
      )}

      <ol className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Step
          icon={<Archive className="h-6 w-6" />}
          label={t(`dataQuality.sourceDocs.access.total.${totalKey}`)}
          value={n(a.total)}
        />
        <Step
          icon={<FileText className="h-6 w-6" />}
          label={t("dataQuality.sourceDocs.access.withFile")}
          value={n(a.withFile)}
          share={t("dataQuality.sourceDocs.access.ofTotal", { pct: fmtPct(sharePct(a.withFile, a.total), a.withFile) })}
        >
          {a.noFile > 0 && <p>{t("dataQuality.sourceDocs.access.noFile", { n: n(a.noFile) })}</p>}
        </Step>
        <Step
          icon={<Unlock className="h-6 w-6" />}
          label={t("dataQuality.sourceDocs.access.public")}
          value={n(a.isPublic)}
          share={t("dataQuality.sourceDocs.access.ofWithFile", { pct: fmtPct(publicPct, a.isPublic) })}
          tone="public"
        >
          <p>{t("dataQuality.sourceDocs.access.publicRedacted", { n: n(a.redacted) })}</p>
          {a.publisherLink > 0 && (
            <p>{t("dataQuality.sourceDocs.access.publicPublisher", { n: n(a.publisherLink) })}</p>
          )}
          {a.notYetRedacted > 0 && (
            <p>{t("dataQuality.sourceDocs.access.publicNotYet", { n: n(a.notYetRedacted) })}</p>
          )}
        </Step>
        <Step
          icon={<Lock className="h-6 w-6" />}
          label={t("dataQuality.sourceDocs.access.private")}
          value={n(a.isPrivate)}
          share={t("dataQuality.sourceDocs.access.ofWithFile", { pct: fmtPct(privatePct, a.isPrivate) })}
          tone="private"
        >
          <p>{t("dataQuality.sourceDocs.access.privateNote")}</p>
        </Step>
      </ol>

      {a.withFile > 0 && (
        <div className="mt-5 max-w-3xl">
          <div
            role="img"
            aria-label={t("dataQuality.sourceDocs.access.barLabel", {
              public: n(a.isPublic),
              private: n(a.isPrivate),
              withFile: n(a.withFile),
            })}
            className="flex h-3 w-full overflow-hidden rounded-full bg-muted"
          >
            {a.isPublic > 0 && (
              <div className="h-full bg-success" style={{ width: `${Math.max(publicPct, 0.5)}%` }} />
            )}
            {a.isPrivate > 0 && (
              <div className="h-full bg-tone-amber" style={{ width: `${Math.max(privatePct, 0.5)}%` }} />
            )}
          </div>
          <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm bg-success" />
              {t("dataQuality.sourceDocs.access.legendPublic")}
            </span>
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm bg-tone-amber" />
              {t("dataQuality.sourceDocs.access.legendPrivate")}
            </span>
          </p>
        </div>
      )}

      <div className="mt-10 max-w-3xl rounded-lg bg-muted/60 p-5 md:p-6">
        <h3 className="font-card-title">{t("dataQuality.sourceDocs.explain.heading")}</h3>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">{t("dataQuality.sourceDocs.explain.redacted")}</p>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">{t("dataQuality.sourceDocs.explain.private")}</p>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">{t("dataQuality.sourceDocs.explain.publisher")}</p>
      </div>
    </section>
  );
}
