import { describe, expect, it } from "vitest";

import { entityCasesPage, entityCasesPagePath } from "./entity-cases-page";

describe("entityCasesPage", () => {
  it.each([
    ["", 1],
    ["?page=1", 1],
    ["?page=2", 2],
    ["?page=14", 14],
    ["?page=0", 1],
    ["?page=-3", 1],
    ["?page=2.5", 1],
    ["?page=abc", 1],
    ["?page=2&page=3", 1],
    ["?utm_source=x&page=3", 3],
    ["?page=99999", 1],
  ])("%s → %d", (search, page) => {
    expect(entityCasesPage(search)).toBe(page);
  });
});

describe("entityCasesPagePath", () => {
  it("is the bare entity URL for page 1 and ?page=N after", () => {
    expect(entityCasesPagePath("location/district/jhapa-np0104", 1)).toBe("/entity/location/district/jhapa-np0104/");
    expect(entityCasesPagePath("/location/district/jhapa-np0104/", 3)).toBe(
      "/entity/location/district/jhapa-np0104/?page=3",
    );
  });
});
