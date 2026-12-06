import { beforeEach, describe, expect, it } from "vitest";

import { publicIssueTarget, supporterToken } from "./supporter";

beforeEach(() => window.localStorage.clear());

describe("supporterToken", () => {
  it("is made once and kept for the browser", () => {
    const first = supporterToken();
    expect(first).toMatch(/^[A-Za-z0-9-]{16,64}$/);
    expect(supporterToken()).toBe(first);
    expect(window.localStorage.getItem("consultation-supporter")).toBe(first);
  });

  it("replaces a value the API would refuse", () => {
    window.localStorage.setItem("consultation-supporter", "bad token");
    expect(supporterToken()).not.toBe("bad token");
  });
});

it("names a public issue's target by its id", () => {
  expect(publicIssueTarget(42)).toBe("issue-42");
});
