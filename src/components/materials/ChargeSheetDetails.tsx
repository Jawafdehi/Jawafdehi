import { useTranslation } from "react-i18next";
import { formatBigo } from "@/utils/number";

/**
 * The machine-extracted fields of an Attorney-General charge sheet
 * (API `materials.charge_sheet_metadata`): filed with, offence, accused, claimed
 * amount. Rendered as rows of the material page's Summary list, with a note that
 * says they were read automatically from the transcript.
 *
 * Rules the API already enforces, which this component must not undo:
 * - names are shown exactly as the transcript prints them, aliases included;
 * - `jawafdehi:accusedComplete === false` means the list is partial, so it ends
 *   with "and others" rather than reading as the whole list;
 * - nothing here is ever written for a sensitive or juvenile case — absence of
 *   the keys is normal and renders nothing.
 */

export const CHARGE_SHEET_KEYS = [
  "jawafdehi:court",
  "jawafdehi:courtId",
  "jawafdehi:district",
  "jawafdehi:caseSubject",
  "jawafdehi:caseType",
  "jawafdehi:accused",
  "jawafdehi:accusedComplete",
  "jawafdehi:accusedCount",
  "jawafdehi:claimedAmountNPR",
  "jawafdehi:autoMetadata",
  "jawafdehi:metadataProvenance",
] as const;

type Row = { key: string; label: string; value: React.ReactNode };

const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : null;

export function chargeSheetRows(
  data: Record<string, unknown> | undefined,
  t: (key: string, fallback: string, opts?: Record<string, unknown>) => string,
  language: string,
): Row[] {
  if (!data) return [];
  const rows: Row[] = [];
  const court = str(data["jawafdehi:court"]);
  if (court) {
    rows.push({ key: "court", label: t("chargeSheet.filedWith", "Filed with"), value: court });
  }
  const subject = str(data["jawafdehi:caseSubject"]);
  if (subject) {
    rows.push({ key: "offence", label: t("chargeSheet.offence", "Offence"), value: subject });
  }
  const accused = Array.isArray(data["jawafdehi:accused"])
    ? (data["jawafdehi:accused"] as unknown[]).map(str).filter((x): x is string => !!x)
    : [];
  if (accused.length) {
    const partial = data["jawafdehi:accusedComplete"] !== true;
    rows.push({
      key: "accused",
      label: t("chargeSheet.accused", "Accused"),
      value: (
        <>
          {accused.join(", ")}
          {partial ? ` ${t("chargeSheet.andOthers", "and others")}` : null}
        </>
      ),
    });
  } else if (typeof data["jawafdehi:accusedCount"] === "number") {
    rows.push({
      key: "accusedCount",
      label: t("chargeSheet.accused", "Accused"),
      value: t("chargeSheet.accusedCount", "{{count}} people", {
        count: data["jawafdehi:accusedCount"] as number,
      }),
    });
  }
  const amount = data["jawafdehi:claimedAmountNPR"];
  if (typeof amount === "number" && amount > 0) {
    rows.push({
      key: "amount",
      label: t("chargeSheet.claimedAmount", "Claimed amount (बिगो)"),
      value: formatBigo(amount, language),
    });
  }
  return rows;
}

export function ChargeSheetNote() {
  const { t } = useTranslation();
  return (
    <p className="mt-3 text-sm text-muted-foreground">
      {t(
        "chargeSheet.autoNote",
        "Filed with, offence, accused and claimed amount were extracted automatically from the transcript and may contain errors. The original document is authoritative.",
      )}
    </p>
  );
}
