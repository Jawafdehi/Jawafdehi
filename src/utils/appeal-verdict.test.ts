import { describe, expect, it } from "vitest";

import type { CaseDates, JawafEntity } from "@/types/jds";
import { outcomeBadgeClass } from "@/utils/case-outcome";
import {
  appealBadgeClass,
  appealResult,
  appealWithForumLabel,
  accusedAppeal,
  outcomeForum,
} from "@/utils/appeal-verdict";

const SPECIAL = "https://jawafdehi.org/courtcase/special/071-cr-0255";
const SUPREME = "https://jawafdehi.org/courtcase/supreme/073-cr-0904";
const SUPREME_2 = "https://jawafdehi.org/courtcase/supreme/074-cr-0001";

const decided: CaseDates = {
  stages: [
    { stage: "initial", courtcase_iri: SPECIAL, start: "2015-03-09", end: "2016-09-08" },
    { stage: "appeal", courtcase_iri: SUPREME, start: "2017-01-22", end: "2022-01-06" },
  ],
};
const pending: CaseDates = {
  stages: [
    { stage: "initial", courtcase_iri: SPECIAL, start: "2015-03-09", end: "2016-09-08" },
    { stage: "appeal", courtcase_iri: SUPREME, start: "2017-01-22" },
  ],
};

const accused = (name: string): JawafEntity => ({
  nes_id: `https://jawafdehi.org/entity/person/${name}`,
  display_name: name,
  type: "accused",
  outcome: "convicted",
});
const location: JawafEntity = { nes_id: null, display_name: "Kawasoti", type: "location" };

describe("appealResult", () => {
  it("reads a failed appeal as upheld, never as 'claim denied'", () => {
    expect(appealResult("AFFIRMED")).toBe("upheld");
    expect(appealResult("CLAIM_DENIED")).toBe("upheld");
  });

  it("maps the reversals", () => {
    expect(appealResult("REVERSED")).toBe("overturned");
    expect(appealResult("PARTIALLY_REVERSED")).toBe("partly_overturned");
  });

  it("says nothing for a pending or unclassifiable verdict", () => {
    for (const v of [null, undefined, "", "PROCEDURAL", "STRUCK_OFF", "ACQUITTED"]) {
      expect(appealResult(v)).toBeNull();
    }
  });
});

describe("accusedAppeal", () => {
  const reversed = { [SUPREME]: "REVERSED" };
  const upheld = { [SUPREME]: "AFFIRMED" };
  const [a, b, c] = [accused("a"), accused("b"), accused("c")];
  const onAppeal = (...people: JawafEntity[]) => ({ [SUPREME]: people.map((p) => p.nes_id!) });

  describe("one accused", () => {
    it("is the defendant's, whatever the appeal did", () => {
      expect(accusedAppeal(a, [a, location], decided, reversed, undefined, "en")).toEqual({
        result: "overturned",
        forum: "Supreme Court",
      });
    });

    it("still is when the docket's parties confirm them", () => {
      expect(accusedAppeal(a, [a], decided, reversed, onAppeal(a), "en")?.result).toBe("overturned");
    });

    it("is not when the docket's parties name someone else", () => {
      expect(accusedAppeal(a, [a], decided, reversed, onAppeal(b), "en")).toBeNull();
    });

    it("is nobody's when the case has two appeals", () => {
      const two: CaseDates = {
        stages: [
          ...decided.stages,
          { stage: "appeal", courtcase_iri: SUPREME_2, start: "2023-01-01", end: "2024-01-01" },
        ],
      };
      expect(accusedAppeal(a, [a], two, { ...reversed, [SUPREME_2]: "AFFIRMED" }, undefined, "en")).toBeNull();
    });

    it("is null while the appeal is pending", () => {
      expect(accusedAppeal(a, [a], pending, { [SUPREME]: null }, undefined, "en")).toBeNull();
    });

    it("is null for an appeal stage with no end date even if a verdict is served", () => {
      expect(accusedAppeal(a, [a], pending, upheld, undefined, "en")).toBeNull();
    });

    it("is null without appeal_verdicts", () => {
      expect(accusedAppeal(a, [a], decided, undefined, undefined, "en")).toBeNull();
    });
  });

  describe("several accused", () => {
    it("shows an upheld appeal to an accused who was on it", () => {
      expect(accusedAppeal(a, [a, b], decided, upheld, onAppeal(a, b), "ne")).toEqual({
        result: "upheld",
        forum: "सर्वोच्च अदालत",
      });
    });

    it("reads a denied appeal as upheld too", () => {
      expect(
        accusedAppeal(a, [a, b], decided, { [SUPREME]: "CLAIM_DENIED" }, onAppeal(a), "en")?.result,
      ).toBe("upheld");
    });

    it("shows nothing to an accused the appeal left out", () => {
      expect(accusedAppeal(c, [a, b, c], decided, upheld, onAppeal(a, b), "en")).toBeNull();
    });

    it("shows nothing for a reversal: the docket verdict cannot say what changed for whom", () => {
      expect(accusedAppeal(a, [a, b], decided, reversed, onAppeal(a, b), "en")).toBeNull();
      expect(
        accusedAppeal(a, [a, b], decided, { [SUPREME]: "PARTIALLY_REVERSED" }, onAppeal(a, b), "en"),
      ).toBeNull();
    });

    it("shows nothing before the API says who was on the appeal", () => {
      expect(accusedAppeal(a, [a, b], decided, upheld, undefined, "en")).toBeNull();
      expect(accusedAppeal(a, [a, b], decided, upheld, { [SUPREME]: [] }, "en")).toBeNull();
    });

    it("uses the one appeal the accused was on when the case has two", () => {
      const two: CaseDates = {
        stages: [
          ...decided.stages,
          { stage: "appeal", courtcase_iri: SUPREME_2, start: "2023-01-01", end: "2024-01-01" },
        ],
      };
      const verdicts = { [SUPREME]: "REVERSED", [SUPREME_2]: "AFFIRMED" };
      const parties = { [SUPREME]: [b.nes_id!], [SUPREME_2]: [a.nes_id!] };
      expect(accusedAppeal(a, [a, b], two, verdicts, parties, "en")?.result).toBe("upheld");
    });

    it("shows nothing to an accused on two decided appeals", () => {
      const two: CaseDates = {
        stages: [
          ...decided.stages,
          { stage: "appeal", courtcase_iri: SUPREME_2, start: "2023-01-01", end: "2024-01-01" },
        ],
      };
      const verdicts = { [SUPREME]: "AFFIRMED", [SUPREME_2]: "AFFIRMED" };
      const parties = { [SUPREME]: [a.nes_id!], [SUPREME_2]: [a.nes_id!] };
      expect(accusedAppeal(a, [a, b], two, verdicts, parties, "en")).toBeNull();
    });
  });

  it("is never drawn for anyone but an accused", () => {
    expect(accusedAppeal(location, [a, location], decided, upheld, onAppeal(a), "en")).toBeNull();
  });
});

describe("a person the appeal court acquitted", () => {
  const cleared: JawafEntity = {
    ...accused("a"),
    outcome: "acquitted",
    notes: "रु.५,००० लिएको आरोप। सर्वोच्च अदालतले २०८२ असार १० मा विशेष अदालतको फैसला उल्टी गरी सफाइ दियो।",
  };
  // Acquitted by the first court; the note never credits the Supreme Court.
  const clearedBelow: JawafEntity = {
    ...accused("b"),
    outcome: "acquitted",
    notes: "विशेष अदालतले सफाइ दियो।",
  };
  const convicted: JawafEntity = { ...accused("c"), notes: cleared.notes };
  const forum = (e: JawafEntity, dates: CaseDates, verdict: string | null) =>
    outcomeForum(e, dates, { [SUPREME]: verdict }, "en");
  const line = (e: JawafEntity, all: JawafEntity[], verdict: string) =>
    accusedAppeal(e, all, decided, { [SUPREME]: verdict }, undefined, "en");

  it("gets a bare verdict and no 'overturned' line when the appeal changed the result", () => {
    for (const verdict of ["REVERSED", "PARTIALLY_REVERSED", "PARTIALLY_UPHELD"]) {
      expect(forum(cleared, decided, verdict)).toBeNull();
      expect(line(cleared, [cleared], verdict)).toBeNull();
    }
  });

  it("keeps the first court when the appeal was upheld", () => {
    expect(forum(cleared, decided, "AFFIRMED")).toBe("Special Court");
    expect(line(cleared, [cleared], "AFFIRMED")?.result).toBe("upheld");
  });

  it("keeps the first court while the appeal is pending, or when there is none", () => {
    expect(forum(cleared, pending, "REVERSED")).toBe("Special Court");
    expect(forum(cleared, { stages: [decided.stages[0]] }, null)).toBe("Special Court");
  });

  it("changes nothing for a person who stands convicted", () => {
    expect(forum(convicted, decided, "REVERSED")).toBe("Special Court");
    expect(line(convicted, [convicted], "REVERSED")?.result).toBe("overturned");
  });

  it("is told apart from a co-accused the first court acquitted", () => {
    expect(forum(cleared, decided, "PARTIALLY_REVERSED")).toBeNull();
    expect(forum(clearedBelow, decided, "PARTIALLY_REVERSED")).toBe("Special Court");
    expect(forum({ ...clearedBelow, notes: "" }, decided, "REVERSED")).toBe("Special Court");
  });

  it("is not read from a note saying the Supreme Court undid an acquittal", () => {
    const notes = "सर्वोच्च अदालतले विशेष अदालतले सफाइ दिएको फैसला उल्टी गर्‍यो।";
    expect(forum({ ...clearedBelow, notes }, decided, "REVERSED")).toBe("Special Court");
  });

  it("is not read from a sentence where the first court did the acquitting", () => {
    for (const notes of [
      "सर्वोच्च अदालतमा पुनरावेदन परेको यस मुद्दामा विशेष अदालतले सफाइ दियो।",
      "सर्वोच्च अदालतले सदर गरेको फैसलामा विशेष अदालतले सफाइ दियो।",
    ]) {
      expect(forum({ ...clearedBelow, notes }, decided, "REVERSED")).toBe("Special Court");
    }
  });

  it("never names the first court for a remand", () => {
    expect(forum({ ...cleared, outcome: "remanded" }, decided, null)).toBeNull();
  });
});

describe("labels", () => {
  it("names the court before the result", () => {
    expect(appealWithForumLabel({ result: "overturned", forum: "Supreme Court" }, "en")).toBe(
      "Supreme Court: overturned",
    );
    expect(appealWithForumLabel({ result: "upheld", forum: "सर्वोच्च अदालत" }, "ne")).toBe(
      "सर्वोच्च अदालत: सदर",
    );
  });
});

describe("appealBadgeClass", () => {
  it("keeps the verdict's colour when the appeal upheld it", () => {
    expect(appealBadgeClass("upheld", "convicted")).toBe(outcomeBadgeClass("convicted"));
    expect(appealBadgeClass("upheld", "acquitted")).toBe(outcomeBadgeClass("acquitted"));
  });

  it("never repeats the verdict's colour on a reversal", () => {
    for (const result of ["overturned", "partly_overturned"] as const) {
      expect(appealBadgeClass(result, "convicted")).not.toBe(outcomeBadgeClass("convicted"));
      expect(appealBadgeClass(result, "acquitted")).not.toBe(outcomeBadgeClass("acquitted"));
      expect(appealBadgeClass(result, "convicted")).toMatch(/bg-secondary/);
    }
  });
});
