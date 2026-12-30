// SPDX-License-Identifier: Hippocratic-3.0
import { useTranslation } from "react-i18next";

/** Said where we hold the original file of a document but it is not public. */
export function ClosedOriginalNote({ className }: Readonly<{ className: string }>) {
  const { t } = useTranslation();
  return (
    <p className={className} data-testid="original-closed">
      {t("documentSource.originalClosed")}
    </p>
  );
}
