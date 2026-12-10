import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = resolve(process.cwd());
const locale = (lang: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(ROOT, `src/i18n/locales/${lang}.json`), "utf8"));

const en = locale("en");
const ne = locale("ne");

function at(bundle: Record<string, unknown>, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (node, key) =>
        node && typeof node === "object"
          ? (node as Record<string, unknown>)[key]
          : undefined,
      bundle,
    );
}

describe("email label i18n keys", () => {
  const EMAIL_LABEL_KEYS = [
    "caseDetail.emailLabel",
    "report.page.emailLabel",
    "author.emailLabel",
  ];

  it.each(EMAIL_LABEL_KEYS)("%s exists in both en.json and ne.json", (key) => {
    expect(at(en, key), `${key} missing from en.json`).toBeTypeOf("string");
    expect(at(ne, key), `${key} missing from ne.json`).toBeTypeOf("string");
  });

  it("caseDetail.emailLabel matches the sibling whatsappLabel pattern", () => {
    expect(at(en, "caseDetail.emailLabel")).toBe("Email");
    expect(at(ne, "caseDetail.emailLabel")).toBe("इमेल");
  });
});
