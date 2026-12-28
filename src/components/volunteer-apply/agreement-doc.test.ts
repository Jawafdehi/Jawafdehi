// SPDX-License-Identifier: Hippocratic-3.0
import { existsSync } from "node:fs";
import { expect, it } from "vitest";

import { agreementHtml, VOLUNTEER_AGREEMENT_URL } from "./agreement-doc";
import { CODE_OF_CONDUCT_PATH } from "./agreement-text";

it("prints the full address of a Code of Conduct this site serves", () => {
  expect(agreementHtml({ origin: "" })).toContain(`https://jawafdehi.org${CODE_OF_CONDUCT_PATH}</li>`);
  for (const file of [CODE_OF_CONDUCT_PATH, VOLUNTEER_AGREEMENT_URL]) expect(existsSync(`public${file}`)).toBe(true);
});
