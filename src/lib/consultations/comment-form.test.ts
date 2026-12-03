import { beforeEach, describe, expect, it } from "vitest";

import type { CommentInput } from "@/types/consultation";
import { clearDraft, loadDraft, saveDraft, toPayload, validateComment } from "./comment-form";

const base: CommentInput = {
  section: "3.7.1ka",
  display_name: "राम बहादुर थापा",
  anonymous: false,
  country: "qa",
  suggestion: "हदबन्दी स्पष्ट गर्नुपर्छ",
  justification: "",
  consent_forward: true,
};

describe("validateComment", () => {
  it("accepts a complete comment", () => {
    expect(validateComment(base)).toEqual({});
  });

  it("requires consent to publish and forward", () => {
    expect(validateComment({ ...base, consent_forward: false })).toEqual({
      consent_forward: "consentRequired",
    });
  });

  it("requires a name unless anonymous", () => {
    expect(validateComment({ ...base, display_name: "  " })).toEqual({
      display_name: "nameRequired",
    });
    expect(validateComment({ ...base, display_name: "", anonymous: true })).toEqual({});
  });

  it("requires a suggestion and caps lengths", () => {
    expect(validateComment({ ...base, suggestion: " " }).suggestion).toBe("suggestionRequired");
    expect(validateComment({ ...base, suggestion: "क".repeat(3001) }).suggestion).toBe("tooLong");
    expect(validateComment({ ...base, justification: "क".repeat(3001) }).justification).toBe("tooLong");
  });
});

describe("toPayload", () => {
  it("trims, upper-cases the country and drops the name when anonymous", () => {
    expect(toPayload({ ...base, anonymous: true, suggestion: " x ", country: "qa" })).toMatchObject({
      display_name: "",
      suggestion: "x",
      country: "QA",
    });
  });
});

describe("draft across the sign-in redirect", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("saves, loads and clears per consultation", () => {
    saveDraft("mofa-nrn", base);
    expect(loadDraft("mofa-nrn")).toEqual(base);
    expect(loadDraft("other")).toBeNull();
    clearDraft("mofa-nrn");
    expect(loadDraft("mofa-nrn")).toBeNull();
  });
});
