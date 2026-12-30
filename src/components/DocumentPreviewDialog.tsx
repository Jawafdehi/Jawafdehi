import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Minus,
  Plus,
  X,
} from "@/components/icons";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ClientOnly } from "@/components/ClientOnly";
import { DocumentNotice } from "@/components/DocumentNotice";
import { DocumentsLeftBar } from "@/components/DocumentsLeft";
import { getDocumentCheckUrl, getDocumentProxyUrl, getDocumentViewerUrl, documentsLeftOf, isMissingFile, NO_FILES, refusalOf, type DocumentsLeft, type Refusal } from "@/utils/document-preview-url";
import { lazyChunk } from "@/lib/chunk-reload";
import { ORIGINAL_DOCUMENT_REL } from "@/lib/original-document";

const PdfDocumentPreview = lazy(lazyChunk(() => import("@/components/PdfDocumentPreview"), (m) => m.PdfDocumentPreview));

export type PreviewDocument = {
  title: string;
  type: "markdown" | "pdf";
  url: string;
  /** The record whose redacted PDF this is (`<source>/<id>`): it is loaded by record, not by address. */
  material?: string;
  /** The publisher's own copy or page, offered when our file can't be opened. */
  sourceUrl?: string;
};

interface DocumentPreviewDialogProps {
  document: PreviewDocument | null;
  /** 1-based page to scroll to once a PDF has loaded (e.g. the page a section is on). */
  initialPage?: number;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

interface DocumentPreviewViewerProps {
  document: PreviewDocument;
  initialPage?: number;
  fullPage?: boolean;
  onClose?: () => void;
}

type PdfPageSize = {
  height: number;
  width: number;
};

const PAGE_RENDER_RADIUS = 2;
const THUMBNAIL_RENDER_RADIUS = 1;

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

export function DocumentPreviewViewer({
  document,
  fullPage = false,
  initialPage,
  onClose,
}: Readonly<DocumentPreviewViewerProps>) {
  const { t } = useTranslation();
  const [markdown, setMarkdown] = useState("");
  const [markdownError, setMarkdownError] = useState(false);
  // The file was refused, not broken: closed, behind a check, or over a limit.
  const [refusal, setRefused] = useState<Refusal | null>(null);
  const missing = isMissingFile(document.url) || (NO_FILES && Boolean(document.material));
  const refused: Refusal | null = missing ? { why: "missing" } : refusal;
  const [left, setLeft] = useState<DocumentsLeft | null>(null);
  // The PDF is fetched here, once, for the pages and the thumbnails both.
  const [pdfFile, setPdfFile] = useState<Blob | null>(null);
  const [isLoadingMarkdown, setIsLoadingMarkdown] = useState(false);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [pdfError, setPdfError] = useState(false);
  const [pageSizes, setPageSizes] = useState<Record<number, PdfPageSize>>({});
  const [previewWidth, setPreviewWidth] = useState(760);
  const [zoom, setZoom] = useState(1);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const pdfLoadIdRef = useRef(0);
  const jumpedToInitialPageRef = useRef(false);

  const isMarkdown = document.type === "markdown";
  const previewUrl = useMemo(() => getDocumentProxyUrl(document.url, false, document.material), [document.url, document.material]);
  const downloadUrl = useMemo(() => getDocumentProxyUrl(document.url, true, document.material), [document.url, document.material]);
  const viewerUrl = useMemo(() => getDocumentViewerUrl(document), [document]);
  const renderedPageWidth = Math.round(previewWidth * zoom);

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  useEffect(() => {
    if (missing) return;
    const controller = new AbortController();
    const isText = document.type === "markdown";

    setRefused(null);
    setLeft(null);
    setPdfFile(null);
    setMarkdown("");
    setMarkdownError(false);
    setIsLoadingMarkdown(isText);

    fetch(previewUrl, { signal: controller.signal })
      .then((response) => {
        const refusal = refusalOf(response);
        if (refusal) {
          setRefused(refusal);
          return;
        }
        if (!response.ok) {
          throw new Error(`Failed to load the document: ${response.status}`);
        }

        setLeft(documentsLeftOf(response));
        return isText ? response.text().then(setMarkdown) : response.blob().then(setPdfFile);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (isText) setMarkdownError(true);
        else setPdfError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingMarkdown(false);
        }
      });

    return () => controller.abort();
  }, [document.type, missing, previewUrl]);

  useEffect(() => {
    pdfLoadIdRef.current += 1;
    setPageCount(0);
    setCurrentPage(1);
    setPdfError(false);
    setPageSizes({});
    setZoom(1);
    jumpedToInitialPageRef.current = false;
  }, [previewUrl]);

  useEffect(() => {
    const node = previewContainerRef.current;
    if (!node) return;

    const updateWidth = () => {
      const reservedSpace = fullPage ? 160 : 120;
      setPreviewWidth(Math.max(320, Math.min(node.clientWidth - reservedSpace, 920)));
    };

    updateWidth();

    const resizeObserver = new ResizeObserver(updateWidth);
    resizeObserver.observe(node);

    return () => resizeObserver.disconnect();
  }, [fullPage]);

  const goToPage = (page: number) => {
    const nextPage = clamp(page, 1, Math.max(pageCount, 1));
    setCurrentPage(nextPage);
    pageRefs.current[nextPage]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Once the PDF reports its page count, jump to the requested page (once per document).
  useEffect(() => {
    if (isMarkdown || pageCount === 0 || jumpedToInitialPageRef.current) return;
    jumpedToInitialPageRef.current = true;
    if (!initialPage || initialPage <= 1) return;
    const frame = window.requestAnimationFrame(() => goToPage(initialPage));
    return () => window.cancelAnimationFrame(frame);
    // goToPage closes over pageCount, which is in the deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPage, isMarkdown, pageCount]);

  const zoomOut = () => setZoom((value) => clamp(Number((value - 0.1).toFixed(2)), 0.7, 1.6));
  const zoomIn = () => setZoom((value) => clamp(Number((value + 0.1).toFixed(2)), 0.7, 1.6));
  const shouldRenderPage = (pageNumber: number) =>
    Math.abs(pageNumber - currentPage) <= PAGE_RENDER_RADIUS;
  const shouldRenderThumbnail = (pageNumber: number) =>
    Math.abs(pageNumber - currentPage) <= THUMBNAIL_RENDER_RADIUS;
  const getPageHeight = (pageNumber: number, width: number) => {
    const pageSize = pageSizes[pageNumber];
    if (!pageSize) return Math.round(width * 1.414);

    return Math.round((pageSize.height / pageSize.width) * width);
  };

  useEffect(() => {
    if (isMarkdown || pageCount === 0) return;

    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    let animationFrame = 0;

    const updateCurrentPage = () => {
      animationFrame = 0;

      const readingLine = scrollContainer.scrollTop + scrollContainer.clientHeight * 0.45;
      let nextPage = 1;

      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        const node = pageRefs.current[pageNumber];
        if (!node) continue;

        if (node.offsetTop <= readingLine) {
          nextPage = pageNumber;
        } else {
          break;
        }
      }

      const isAtBottom =
        scrollContainer.scrollTop + scrollContainer.clientHeight >= scrollContainer.scrollHeight - 8;
      if (isAtBottom) {
        nextPage = pageCount;
      }

      setCurrentPage((page) => (page === nextPage ? page : nextPage));
    };

    const scheduleUpdate = () => {
      if (animationFrame) return;
      animationFrame = window.requestAnimationFrame(updateCurrentPage);
    };

    updateCurrentPage();
    scrollContainer.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);

    return () => {
      if (animationFrame) window.cancelAnimationFrame(animationFrame);
      scrollContainer.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [isMarkdown, pageCount, renderedPageWidth]);

  return (
    // min-w-0: the dialog panel is a CSS grid, and a grid item's default
    // min-width is its content's width. Without it the header row (title, open,
    // download) set the panel's width — 691px on a 390px phone — so the title
    // never truncated and the download button sat off-screen.
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-code-surface text-white">
      <div className="flex h-14 shrink-0 items-center gap-3 border-b border-white/10 bg-black px-3">
        {onClose && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-10 w-10 rounded-full text-white hover:bg-white/10 hover:text-white"
            aria-label={t("documentPreview.close")}
            onClick={onClose}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </Button>
        )}

        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-danger text-white">
          <FileText className="h-4 w-4" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-5 text-white">
            {document.title}
          </p>
          <p className="text-xs text-white/60">
            {isMarkdown ? t("documentPreview.textVersion") : t("documentPreview.pdfFile")}
          </p>
        </div>

        {!fullPage && !refused && (
          <Button asChild variant="ghost" size="sm" className="hidden rounded-full text-white hover:bg-white/10 hover:text-white sm:inline-flex">
            <a href={viewerUrl} target="_blank" rel={ORIGINAL_DOCUMENT_REL}>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              {t("documentPreview.openInNewTab")}
            </a>
          </Button>
        )}

        {!refused && (
          <Button asChild variant="ghost" size="sm" className="rounded-full text-white hover:bg-white/10 hover:text-white">
            {/* No `download` on our own files: with it, the browser saves the human check
                instead of showing it. The Worker names the file. */}
            <a href={downloadUrl} download={downloadUrl === document.url || undefined} target="_blank" rel={ORIGINAL_DOCUMENT_REL}>
              <Download className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t("documentPreview.download")}</span>
            </a>
          </Button>
        )}
      </div>

      {left && !refused ? <DocumentsLeftBar value={left} returnUrl={viewerUrl} /> : null}

      {!isMarkdown && !refused && (
        <div className="flex shrink-0 items-center gap-2 bg-code-surface px-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-1 rounded-full bg-[#303134] px-3 py-2 text-sm text-white/85 shadow-sm">
            <span className="hidden text-white/70 sm:inline">{t("documentPreview.page")}</span>
            <input
              className="font-input h-7 w-14 rounded border border-white/20 bg-black/25 px-2 text-center text-white outline-none focus:border-white/60"
              aria-label={t("documentPreview.currentPage")}
              inputMode="numeric"
              value={pageInput}
              onChange={(event) => {
                const value = event.target.value;
                if (value === "" || /^\d+$/.test(value)) {
                  setPageInput(value);

                  const parsedValue = Number.parseInt(value, 10);
                  if (Number.isFinite(parsedValue)) {
                    setCurrentPage(clamp(parsedValue, 1, Math.max(pageCount, 1)));
                  }
                }
              }}
              onBlur={() => {
                if (pageInput === "") {
                  setPageInput(String(currentPage));
                  return;
                }

                goToPage(Number.parseInt(pageInput, 10));
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  const parsedValue = Number.parseInt(pageInput, 10);
                  goToPage(Number.isFinite(parsedValue) ? parsedValue : currentPage);
                }
              }}
            />
            <span className="text-white/60">/ {pageCount || "-"}</span>

            <div className="mx-2 h-5 w-px bg-white/15" aria-hidden="true" />

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full text-white hover:bg-white/10 hover:text-white"
              aria-label={t("documentPreview.previousPage")}
              disabled={currentPage <= 1}
              onClick={() => goToPage(currentPage - 1)}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full text-white hover:bg-white/10 hover:text-white"
              aria-label={t("documentPreview.nextPage")}
              disabled={pageCount === 0 || currentPage >= pageCount}
              onClick={() => goToPage(currentPage + 1)}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>

            <div className="mx-2 h-5 w-px bg-white/15" aria-hidden="true" />

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full text-white hover:bg-white/10 hover:text-white"
              aria-label={t("documentPreview.zoomOut")}
              onClick={zoomOut}
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </Button>
            <span className="w-12 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full text-white hover:bg-white/10 hover:text-white"
              aria-label={t("documentPreview.zoomIn")}
              onClick={zoomIn}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      <div ref={previewContainerRef} className="flex min-h-0 flex-1 overflow-hidden bg-[#050505]">
        {refused ? (
          <DocumentNotice
            refusal={refused}
            checkUrl={getDocumentCheckUrl(document)}
            returnUrl={viewerUrl}
            sourceUrl={document.sourceUrl}
          />
        ) : isMarkdown ? (
          <div ref={scrollContainerRef} className="min-h-0 flex-1 overflow-auto px-4 py-6">
            <div className="mx-auto min-h-full max-w-4xl rounded-sm bg-paper px-6 py-8 text-paper-foreground shadow-2xl sm:px-10">
              {isLoadingMarkdown && (
                <p className="text-sm text-paper-muted">
                  {t("documentPreview.loading")}
                </p>
              )}

              {markdownError && (
                <div className="rounded-lg border border-dashed border-paper-line bg-paper-line/30 p-4 text-sm text-paper-foreground">
                  {t("documentPreview.markdownError")}
                </div>
              )}

              {!isLoadingMarkdown && !markdownError && (
                <div className="font-paragraph content-prose max-w-none break-words">
                  <Markdown remarkPlugins={[remarkGfm]}>{markdown}</Markdown>
                </div>
              )}
            </div>
          </div>
        ) : (
          <ClientOnly
            fallback={
              <div className="flex min-h-0 flex-1 items-center justify-center px-4 py-6">
                <p className="text-sm text-white/70">{t("documentPreview.loading")}</p>
              </div>
            }
          >
            <Suspense
              fallback={
                <div className="flex min-h-0 flex-1 items-center justify-center px-4 py-6">
                  <p className="text-sm text-white/70">{t("documentPreview.loading")}</p>
                </div>
              }
            >
              <PdfDocumentPreview
                currentPage={currentPage}
                getPageHeight={getPageHeight}
                goToPage={goToPage}
                pageCount={pageCount}
                pageRefs={pageRefs}
                pdfError={pdfError}
                pdfFile={pdfFile}
                pdfLoadIdRef={pdfLoadIdRef}
                previewUrl={previewUrl}
                renderedPageWidth={renderedPageWidth}
                scrollContainerRef={scrollContainerRef}
                setPageCount={setPageCount}
                setPageSizes={setPageSizes}
                setPdfError={setPdfError}
                shouldRenderPage={shouldRenderPage}
                shouldRenderThumbnail={shouldRenderThumbnail}
              />
            </Suspense>
          </ClientOnly>
        )}
      </div>
    </div>
  );
}

export function DocumentPreviewDialog({
  document,
  initialPage,
  onOpenChange,
  open,
}: Readonly<DocumentPreviewDialogProps>) {
  if (!document) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="bg-black/85"
        className="h-[94vh] w-[min(98vw,1280px)] max-w-none overflow-hidden border-white/10 bg-code-surface p-0 shadow-2xl sm:rounded-xl [&>button:last-child]:hidden"
      >
        <DialogTitle className="sr-only">{document.title}</DialogTitle>
        <DialogDescription className="sr-only">
          {document.type === "markdown" ? "Document text preview" : "PDF document preview"}
        </DialogDescription>
        <DocumentPreviewViewer
          document={document}
          initialPage={initialPage}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
