import { beforeEach, describe, expect, it } from "vitest";

import type { CommentInput } from "@/types/consultation";
import { clearDraft, isValidPhone, loadDraft, saveDraft, toPayload, validateComment } from "./comment-form";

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

describe("issues (kind = issue)", () => {
  const issue: CommentInput = {
    ...base,
    kind: "issue",
    title: "  सहकारीमा खाता खोल्न पाइँदैन  ",
    category: "G-02",
    affected: "nrn_citizen",
  };

  it("needs a title of at most 200 characters", () => {
    expect(validateComment(issue)).toEqual({});
    expect(validateComment({ ...issue, title: "   " }).title).toBe("titleRequired");
    expect(validateComment({ ...issue, title: "क".repeat(201) }).title).toBe("titleTooLong");
    // A comment needs no title.
    expect(validateComment({ ...base, title: "" }).title).toBeUndefined();
  });

  it("sends an issue without a section and a comment without the issue fields", () => {
    const sent = toPayload(issue);
    expect(sent.kind).toBe("issue");
    expect(sent.section).toBeNull();
    expect(sent.title).toBe("सहकारीमा खाता खोल्न पाइँदैन");
    expect(sent.affected).toBe("nrn_citizen");
    const comment = toPayload({ ...base, title: "x", category: "G-01" } as CommentInput);
    expect(comment).not.toHaveProperty("kind");
    expect(comment).not.toHaveProperty("title");
    expect(comment).not.toHaveProperty("category");
  });

  it("keeps its draft apart from the comment draft", () => {
    saveDraft("nrn", base);
    saveDraft("nrn", issue);
    expect(loadDraft("nrn")?.kind).toBeUndefined();
    expect(loadDraft("nrn", "issue")?.title).toBe(issue.title);
    clearDraft("nrn", "issue");
    expect(loadDraft("nrn", "issue")).toBeNull();
    expect(loadDraft("nrn")).not.toBeNull();
    clearDraft("nrn");
  });
});

describe("city, phone and email (all optional)", () => {
  it("accepts a comment without them, and a draft saved before they existed", () => {
    expect(validateComment(base)).toEqual({});
    const { city: _c, contact_phone: _p, contact_email: _e, ...old } = { ...base, city: "", contact_phone: "", contact_email: "" };
    expect(validateComment(old)).toEqual({});
    expect(toPayload(old)).toMatchObject({ city: "", contact_phone: "", contact_email: "" });
  });

  it("trims what is given", () => {
    const out = toPayload({ ...base, city: " पोखरा ", contact_phone: " +977 9801234567 ", contact_email: " sita@example.com " });
    expect(out).toMatchObject({ city: "पोखरा", contact_phone: "+977 9801234567", contact_email: "sita@example.com" });
  });

  it("checks the email and phone only when filled in", () => {
    expect(validateComment({ ...base, contact_email: "sita" }).contact_email).toBe("emailInvalid");
    expect(validateComment({ ...base, contact_phone: "call me" }).contact_phone).toBe("phoneInvalid");
    expect(validateComment({ ...base, city: "x".repeat(101) }).city).toBe("cityTooLong");
    expect(validateComment({ ...base, contact_email: "sita@example.com", contact_phone: "+977 980-1234567" })).toEqual({});
  });

  it.each([
    ["+977 9801234567", true],
    ["(01) 4-412345", true],
    ["12345", false],
    ["1".repeat(16), false],
    ["98012abc34", false],
  ])("phone %s → %s", (phone, ok) => {
    expect(isValidPhone(phone)).toBe(ok);
  });
});
