import Markdown from "react-markdown";
import { useTranslation } from "react-i18next";

import { FileText, MessageSquare } from "@/components/icons";
import { noFilesPlugins } from "@/lib/no-files";
import { cn } from "@/lib/utils";
import { sectionDomId, type SectionNode } from "@/lib/consultations/section-tree";

interface SectionViewProps {
  node: SectionNode;
  activeAnchor: string | null;
  onComment: (anchor: string) => void;
  /** Opens the original PDF at this page; omitted when there is no original. */
  onViewOriginal?: (page: number) => void;
  formatNumber?: (n: number) => string;
}

/**
 * One section of the draft and its children. The draft's own words are the
 * number, the printed heading and the body. `topic` is OUR label and is drawn as a
 * muted, marked chip so it is never mistaken for the draft's heading. Quoted text
 * the draft inserts into another Act is a blockquote, set off with a rule.
 */
export function SectionView({
  node,
  activeAnchor,
  onComment,
  onViewOriginal,
  formatNumber = String,
}: Readonly<SectionViewProps>) {
  const { t } = useTranslation();
  const active = activeAnchor === node.anchor;
  const HeadingTag = node.depth === 0 ? "h2" : "h3";

  return (
    <section
      id={sectionDomId(node.anchor)}
      aria-labelledby={`${sectionDomId(node.anchor)}-h`}
      className={cn("scroll-mt-24", node.depth > 0 && "border-l border-border pl-4 md:pl-6")}
    >
      <div
        className={cn(
          "group rounded-lg py-3 transition-colors",
          active && "bg-primary/[0.05] ring-1 ring-primary/20 px-3 -mx-3",
        )}
      >
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <HeadingTag
            id={`${sectionDomId(node.anchor)}-h`}
            className={cn("font-semibold text-foreground", node.depth === 0 ? "text-lg md:text-xl" : "text-base")}
          >
            {node.number && <span className="mr-1.5 tabular-nums">{node.number}</span>}
            {node.heading}
          </HeadingTag>
          {node.topic && (
            <span
              className="inline-flex items-center rounded-full border border-dashed border-muted-foreground/40 px-2 py-0.5 text-xs text-muted-foreground"
              title={t("consultations.editorialTopicHint")}
            >
              <span className="sr-only">{t("consultations.editorialTopic")}: </span>
              {node.topic}
            </span>
          )}
        </div>

        {node.body_md && (
          <div className="mt-2 text-[15px] leading-7 text-foreground [&_blockquote]:my-3 [&_p]:my-2">
            <Markdown
              rehypePlugins={noFilesPlugins()}
              components={{
                blockquote: ({ children }) => (
                  <blockquote
                    className="rounded-r-md border-l-4 border-primary/40 bg-muted/50 py-1 pl-4 pr-2"
                    aria-label={t("consultations.insertedText")}
                  >
                    {children}
                  </blockquote>
                ),
              }}
            >
              {node.body_md}
            </Markdown>
          </div>
        )}

        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            onClick={() => onComment(node.anchor)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-sm text-primary transition-colors hover:bg-primary/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`${t("consultations.commentOnSection")}: ${node.ref}`}
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            {t("consultations.commentCount", {
              count: node.comment_count,
              n: formatNumber(node.comment_count),
            })}
          </button>
          {onViewOriginal && (
            <button
              type="button"
              onClick={() => onViewOriginal(node.page_no)}
              className="inline-flex min-h-9 items-center gap-1.5 text-xs text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              {t("consultations.viewOriginal")} · {t("consultations.pageN", { n: formatNumber(node.page_no) })}
            </button>
          )}
        </div>
      </div>

      {node.children.length > 0 && (
        <div className="mt-1 space-y-1">
          {node.children.map((child) => (
            <SectionView
              key={child.anchor}
              node={child}
              activeAnchor={activeAnchor}
              onComment={onComment}
              onViewOriginal={onViewOriginal}
              formatNumber={formatNumber}
            />
          ))}
        </div>
      )}
    </section>
  );
}
