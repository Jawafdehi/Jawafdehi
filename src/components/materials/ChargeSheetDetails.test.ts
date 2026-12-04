import { describe, expect, it } from "vitest";
import { chargeSheetRows } from "@/components/materials/ChargeSheetDetails";
import { filterGroupsFor } from "@/components/search/filter-groups";

const t = (_key: string, fallback: string, opts?: Record<string, unknown>) =>
  fallback.replace("{{count}}", String(opts?.count ?? ""));

const valueText = (rows: ReturnType<typeof chargeSheetRows>, key: string) => {
  const row = rows.find((r) => r.key === key);
  if (!row) return undefined;
  if (typeof row.value === "string") return row.value;
  // the accused row is a fragment: [names, " and others" | null]
  const children = (row.value as { props: { children: unknown[] } }).props.children;
  return children.filter(Boolean).join("");
};

describe("chargeSheetRows", () => {
  const base = {
    "jawafdehi:court": "भक्तपुर जिल्ला अदालत",
    "jawafdehi:caseSubject": "बैंकिङ्ग कसूर",
    "jawafdehi:accused": ["राम बहादुर थापा", "श्याम श्रेष्ठ भन्ने श्याम लाल श्रेष्ठ"],
    "jawafdehi:accusedComplete": true,
    "jawafdehi:claimedAmountNPR": 250000,
  };

  it("renders filed-with, offence, accused as printed, and the amount", () => {
    const rows = chargeSheetRows(base, t, "en");
    expect(rows.map((r) => r.key)).toEqual(["court", "offence", "accused", "amount"]);
    expect(valueText(rows, "accused")).toBe("राम बहादुर थापा, श्याम श्रेष्ठ भन्ने श्याम लाल श्रेष्ठ");
    expect(valueText(rows, "amount")).toBe("Rs 2.50 Lakh");
  });

  it("says 'and others' when the list is not known to be complete", () => {
    const rows = chargeSheetRows({ ...base, "jawafdehi:accusedComplete": false }, t, "en");
    expect(valueText(rows, "accused")).toMatch(/ and others$/);
    const unknown = chargeSheetRows({ ...base, "jawafdehi:accusedComplete": undefined }, t, "en");
    expect(valueText(unknown, "accused")).toMatch(/ and others$/);
  });

  it("falls back to a count when no names were written", () => {
    const rows = chargeSheetRows(
      { "jawafdehi:accusedCount": 3, "jawafdehi:court": "x अदालत" },
      t,
      "en",
    );
    expect(valueText(rows, "accusedCount")).toBe("3 people");
  });

  it("renders nothing for a material without the fields (e.g. a withheld sensitive case)", () => {
    expect(chargeSheetRows({ name: { ne: "x" } }, t, "en")).toEqual([]);
    expect(chargeSheetRows(undefined, t, "en")).toEqual([]);
  });

  it("ignores wrong-typed values", () => {
    const rows = chargeSheetRows(
      { "jawafdehi:accused": "not a list", "jawafdehi:claimedAmountNPR": "lots", "jawafdehi:court": 5 },
      t,
      "en",
    );
    expect(rows).toEqual([]);
  });
});

describe("filterGroupsFor('material')", () => {
  it("offers district and province on the Documents tab", () => {
    const names = filterGroupsFor("material").map((g) => g.name);
    expect(names).toContain("district");
    expect(names).toContain("province");
    expect(names).not.toContain("court");
  });
});
