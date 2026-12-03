import { describe, expect, it } from "vitest";

import i18n from "@/i18n/config";
import { CONSULTATION_STRINGS } from "./consultations";

const keys = (obj: object, prefix = ""): string[] =>
  Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" ? keys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`],
  );

describe("consultation strings", () => {
  it("has the same keys in Nepali and English", () => {
    expect(keys(CONSULTATION_STRINGS.ne).sort()).toEqual(keys(CONSULTATION_STRINGS.en).sort());
  });

  it("registers into the shared i18n store on import, plurals included", () => {
    const en = i18n.getFixedT("en");
    expect(en("consultations.commentCount", { count: 0, n: "0" })).toBe("Comment");
    expect(en("consultations.commentCount", { count: 3, n: "3" })).toBe("3 comments");
    const ne = i18n.getFixedT("ne");
    expect(ne("consultations.daysLeft", { count: 6, n: "६" })).toBe("६ दिन बाँकी");
    expect(ne("consultations.form.errors.consentRequired")).not.toBe("consultations.form.errors.consentRequired");
  });
});
