// SPDX-License-Identifier: Hippocratic-3.0
import { useTranslation } from "react-i18next";

import { ExternalLink, Lock } from "@/components/icons";
import { ORIGINAL_DOCUMENT_REL } from "@/lib/original-document";

/** Shown in place of a document while document files are closed to readers. */
export function DocumentNotice({ sourceUrl }: Readonly<{ sourceUrl?: string }>) {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto px-4 py-6">
      <div role="alert" className="w-full max-w-md rounded-xl border border-border bg-background p-6 text-foreground">
        <Lock className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        <h2 className="mt-3 text-xl font-semibold leading-8 text-primary">{t("documentPreview.closedTitle")}</h2>
        <p className="mt-2 text-base leading-7">{t("documentPreview.closed")}</p>
        {sourceUrl ? (
          <a
            href={sourceUrl}
            target="_blank"
            rel={ORIGINAL_DOCUMENT_REL}
            className="mt-5 inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-muted px-5 text-[15px] text-primary hover:bg-primary/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
