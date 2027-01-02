// SPDX-License-Identifier: Hippocratic-3.0
import { useTranslation } from "react-i18next";

import { ExternalLink } from "@/components/icons";
import { missingText } from "@/lib/no-files";
import { ORIGINAL_DOCUMENT_REL } from "@/lib/original-document";
import { cn } from "@/lib/utils";
import type { Refusal } from "@/utils/document-preview-url";
import { localiseNumber } from "@/utils/number";

const BUTTON =
  "mt-5 inline-flex min-h-11 max-w-full items-center gap-2 rounded-full px-5 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/**
 * Shown in place of a document that can't be opened. `checkUrl` is where
 * Cloudflare shows its check for this document, `returnUrl` where the reader
 * lands after our own check or sign-in: the document, not the page behind it. The wording of the limits is
 * the Worker's limit page's (worker/limit-page.ts); change both together.
 */
export function DocumentNotice({
  refusal,
  checkUrl,
  returnUrl,
  sourceUrl,
}: Readonly<{ refusal: Refusal; checkUrl: string; returnUrl: string; sourceUrl?: string }>) {
  const { t, i18n } = useTranslation();
  const digits = (n: number) => localiseNumber(String(n), i18n.language);
  const { why } = refusal;
  const next = encodeURIComponent(returnUrl);

  const n = why === "documents" ? digits(refusal.limit) : "";
  const wait = why === "signed-in" ? refusal.retryAfter : 0;
  const [unit, amount] =
    wait < 60 ? ["Seconds", wait] : wait <= 3540 ? ["Minutes", Math.ceil(wait / 60)] : ["Hours", Math.ceil(wait / 3600)];

  // Full page loads, not router links: the Worker or Cloudflare answers these.
  const action = {
    closed: null,
    missing: null,
    check: [checkUrl, "checkButton"],
    pages: [`/human-check?next=${next}`, "checkButton"],
    documents: [`/sign-in?next=${next}`, "signIn"],
    address: [`/sign-in?next=${next}`, "signIn"],
    "sign-in": [`/sign-in?next=${next}`, "signIn"],
    "no-token": null,
    "signed-in": null,
  }[why];
  const key = why === "pages" ? "check" : why === "signed-in" ? "stop" : why === "sign-in" ? "account" : why === "no-token" ? "noToken" : why;

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto px-4 py-6">
      <div role="alert" className="w-full max-w-md rounded-xl border border-border bg-background p-6 text-foreground">
        <h2 className="text-2xl font-semibold leading-9 text-primary">{why === "missing" ? missingText("file") : t(`documentPreview.${key}Title`, { n })}</h2>
        {why === "missing" ? null : (
          <p className="mt-2 text-base leading-7">
            {why === "signed-in" ? t(`documentPreview.stop${unit}`, { count: Number(amount), n: digits(Number(amount)) }) : t(`documentPreview.${key}`)}
          </p>
        )}
        {action ? (
          <a href={action[0]} rel={ORIGINAL_DOCUMENT_REL} className={cn(BUTTON, "w-full justify-center bg-primary-surface text-white")}>
            {t(`documentPreview.${action[1]}`)}
          </a>
        ) : null}
        {why === "documents" ? (
          <p className="mt-5 text-base leading-7 text-muted-foreground">{t("documentPreview.documentsTomorrow", { n })}</p>
        ) : null}
        {why === "signed-in" || why === "no-token" ? (
          <p className="mt-5 text-base leading-7 text-muted-foreground">
            {why === "signed-in" ? t("documentPreview.stopMore") : null}{" "}
            <a href="mailto:inquiry@jawafdehi.org" className="text-primary underline underline-offset-4">
              inquiry@jawafdehi.org
            </a>
          </p>
        ) : null}
        {why === "closed" || why === "missing" ? (
          sourceUrl ? (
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
          ) : null
        ) : why === "sign-in" || why === "no-token" ? null : (
          <p className="mt-5 border-t border-border pt-4 text-base leading-7 text-muted-foreground">{t("documentPreview.why")}</p>
        )}
      </div>
    </div>
  );
}
