// SPDX-License-Identifier: Hippocratic-3.0
import { useTranslation } from "react-i18next";

/** Shown in the file viewer when the Worker answers 429 (worker/visitor-limits.ts). */
export function DocumentLimitNotice() {
  const { t } = useTranslation();
  const next = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  return (
    <>
      <p>{t("documentPreview.limit")}</p>
      <a className="mt-3 inline-flex min-h-11 items-center font-semibold underline" href={`/human-check?next=${encodeURIComponent(next)}`}>
        {t("documentPreview.limitContinue")}
      </a>
    </>
  );
}
