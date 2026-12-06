import type { CommentInput, CommentKind } from "@/types/consultation";

export const MAX_FIELD_CHARS = 3000;
export const MAX_NAME_CHARS = 120;
export const MAX_TITLE_CHARS = 200;
export const MAX_CITY_CHARS = 100;

// Loose on purpose (the API has the final say): something@something.tld, and
// digits with the usual separators, 6-15 of them (the E.164 maximum).
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9(][0-9 ()./-]{4,28}$/;

export function isValidPhone(value: string): boolean {
  const digits = value.replace(/\D/g, "").length;
  return PHONE.test(value) && digits >= 6 && digits <= 15;
}

/** i18n keys under `consultations.form.errors`. */
export type CommentFormError =
  | "suggestionRequired"
  | "tooLong"
  | "nameRequired"
  | "consentRequired"
  | "titleRequired"
  | "titleTooLong"
  | "cityTooLong"
  | "phoneInvalid"
  | "emailInvalid";

export type CommentFormErrors = Partial<Record<keyof CommentInput, CommentFormError>>;

/** Mirrors the API's CommentWriteSerializer, so most mistakes are caught before a round trip. */
export function validateComment(input: CommentInput): CommentFormErrors {
  const errors: CommentFormErrors = {};
  if (input.kind === "issue") {
    const title = (input.title ?? "").trim();
    if (!title) errors.title = "titleRequired";
    else if (title.length > MAX_TITLE_CHARS) errors.title = "titleTooLong";
  }
  const suggestion = input.suggestion.trim();
  if (!suggestion) errors.suggestion = "suggestionRequired";
  else if (suggestion.length > MAX_FIELD_CHARS) errors.suggestion = "tooLong";
  if (input.justification.trim().length > MAX_FIELD_CHARS) errors.justification = "tooLong";
  if (!input.anonymous) {
    const name = input.display_name.trim();
    if (!name) errors.display_name = "nameRequired";
    else if (name.length > MAX_NAME_CHARS) errors.display_name = "tooLong";
  }
  if ((input.city ?? "").trim().length > MAX_CITY_CHARS) errors.city = "cityTooLong";
  const phone = (input.contact_phone ?? "").trim();
  if (phone && !isValidPhone(phone)) errors.contact_phone = "phoneInvalid";
  const email = (input.contact_email ?? "").trim();
  if (email && !EMAIL.test(email)) errors.contact_email = "emailInvalid";
  if (!input.consent_forward) errors.consent_forward = "consentRequired";
  return errors;
}

/**
 * The payload as sent: trimmed, no name when anonymous, country upper-cased. A
 * comment carries none of the issue-only fields; an issue is never on a section.
 */
export function toPayload(input: CommentInput): CommentInput {
  const { kind, title, category, affected, ...rest } = input;
  const base: CommentInput = {
    ...rest,
    display_name: rest.anonymous ? "" : rest.display_name.trim(),
    suggestion: rest.suggestion.trim(),
    justification: rest.justification.trim(),
    country: rest.country.trim().toUpperCase(),
    city: (rest.city ?? "").trim(),
    contact_phone: (rest.contact_phone ?? "").trim(),
    contact_email: (rest.contact_email ?? "").trim(),
  };
  if (kind !== "issue") return base;
  return {
    ...base,
    kind,
    section: null,
    title: (title ?? "").trim(),
    category: category ?? "",
    affected: affected ?? "",
  };
}

// ── Draft kept across the sign-in redirect ──

// Comments and issues keep separate drafts, so one never overwrites the other.
const draftKey = (slug: string, kind: CommentKind = "comment") =>
  kind === "issue" ? `consultation-issue-draft:${slug}` : `consultation-draft:${slug}`;

export interface CommentDraft {
  input: CommentInput;
  savedAt: number;
}

const DRAFT_TTL_MS = 2 * 60 * 60 * 1000;

export function saveDraft(slug: string, input: CommentInput): void {
  try {
    window.sessionStorage.setItem(draftKey(slug, input.kind), JSON.stringify({ input, savedAt: Date.now() }));
  } catch {
    // Storage unavailable: the draft is lost on redirect, nothing else breaks.
  }
}

export function loadDraft(slug: string, kind: CommentKind = "comment"): CommentInput | null {
  try {
    const raw = window.sessionStorage.getItem(draftKey(slug, kind));
    if (!raw) return null;
    const draft = JSON.parse(raw) as CommentDraft;
    if (!draft?.input || Date.now() - draft.savedAt > DRAFT_TTL_MS) return null;
    return draft.input;
  } catch {
    return null;
  }
}

export function clearDraft(slug: string, kind: CommentKind = "comment"): void {
  try {
    window.sessionStorage.removeItem(draftKey(slug, kind));
  } catch {
    // ignore
  }
}

/** Where Nepalis abroad mostly live first, then the rest via Intl names. ISO 3166-1 alpha-2. */
export const COUNTRY_CODES: readonly string[] = [
  "NP",
  "IN",
  "QA",
  "SA",
  "AE",
  "MY",
  "KW",
  "BH",
  "OM",
  "JP",
  "KR",
  "US",
  "GB",
  "AU",
  "CA",
  "DE",
  "FR",
  "PT",
  "ES",
  "IT",
  "NL",
  "BE",
  "CH",
  "AT",
  "SE",
  "NO",
  "DK",
  "FI",
  "IE",
  "PL",
  "RO",
  "HR",
  "MT",
  "CY",
  "IL",
  "SG",
  "HK",
  "CN",
  "TH",
  "NZ",
  "RU",
  "MV",
];
