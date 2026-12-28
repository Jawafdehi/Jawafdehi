// SPDX-License-Identifier: Hippocratic-3.0
import { useTranslation } from "react-i18next";

import { ExternalLink, Lock, ShieldCheck } from "@/components/icons";
import { ORIGINAL_DOCUMENT_REL } from "@/lib/original-document";
import { cn } from "@/lib/utils";

const BUTTON =
  "mt-5 inline-flex min-h-11 max-w-full items-center gap-2 rounded-full px-5 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/**
 * Shown in place of a document that can't be opened: closed to readers, or,
 * with `checkUrl`, waiting for the reader to pass a human check there.
 */
export function DocumentNotice({ checkUrl, sourceUrl }: Readonly<{ checkUrl?: string; sourceUrl?: string }>) {
  const { t } = useTranslation();
  const Icon = checkUrl ? ShieldCheck : Lock;

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto px-4 py-6">
      <div role="alert" className="w-full max-w-md rounded-xl border border-border bg-background p-6 text-foreground">
        <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        <h2 className="mt-3 text-xl font-semibold leading-8 text-primary">{t(checkUrl ? "documentPreview.checkTitle" : "documentPreview.closedTitle")}</h2>
        <p className="mt-2 text-base leading-7">{t(checkUrl ? "documentPreview.check" : "documentPreview.closed")}</p>
        {checkUrl ? (
          // A full page load, not a router link: only Cloudflare can show the check.
          <a href={checkUrl} rel={ORIGINAL_DOCUMENT_REL} className={cn(BUTTON, "bg-primary-surface text-white")}>
            {t("documentPreview.checkButton")}
          </a>
        ) : sourceUrl ? (
          <a
            href={sourceUrl}
            target="_blank"
            rel={ORIGINAL_DOCUMENT_REL}
            className={cn(BUTTON, "bg-muted text-primary hover:bg-primary/[0.08]")}
          >
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words py-2">
              {t("documentPreview.publisher", { host: new URL(sourceUrl).hostname.replace(/^www\./, "") })}
            </span>
          </a>
        ) : null}
      </div>
    </div>
  );
}
