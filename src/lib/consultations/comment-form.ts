import type { CommentInput } from "@/types/consultation";

export const MAX_FIELD_CHARS = 3000;
export const MAX_NAME_CHARS = 120;

/** i18n keys under `consultations.form.errors`. */
export type CommentFormError = "suggestionRequired" | "tooLong" | "nameRequired" | "consentRequired";

export type CommentFormErrors = Partial<Record<keyof CommentInput, CommentFormError>>;

/** Mirrors the API's CommentWriteSerializer, so most mistakes are caught before a round trip. */
export function validateComment(input: CommentInput): CommentFormErrors {
  const errors: CommentFormErrors = {};
  const suggestion = input.suggestion.trim();
  if (!suggestion) errors.suggestion = "suggestionRequired";
  else if (suggestion.length > MAX_FIELD_CHARS) errors.suggestion = "tooLong";
  if (input.justification.trim().length > MAX_FIELD_CHARS) errors.justification = "tooLong";
  if (!input.anonymous) {
    const name = input.display_name.trim();
    if (!name) errors.display_name = "nameRequired";
    else if (name.length > MAX_NAME_CHARS) errors.display_name = "tooLong";
  }
  if (!input.consent_forward) errors.consent_forward = "consentRequired";
  return errors;
}

/** The payload as sent: trimmed, no name when anonymous, country upper-cased. */
export function toPayload(input: CommentInput): CommentInput {
  return {
    ...input,
    display_name: input.anonymous ? "" : input.display_name.trim(),
    suggestion: input.suggestion.trim(),
    justification: input.justification.trim(),
    country: input.country.trim().toUpperCase(),
  };
}

// ── Draft kept across the sign-in redirect ──

const draftKey = (slug: string) => `consultation-draft:${slug}`;

export interface CommentDraft {
  input: CommentInput;
  savedAt: number;
}

const DRAFT_TTL_MS = 2 * 60 * 60 * 1000;

export function saveDraft(slug: string, input: CommentInput): void {
  try {
    window.sessionStorage.setItem(draftKey(slug), JSON.stringify({ input, savedAt: Date.now() }));
  } catch {
    // Storage unavailable: the draft is lost on redirect, nothing else breaks.
  }
}

export function loadDraft(slug: string): CommentInput | null {
  try {
    const raw = window.sessionStorage.getItem(draftKey(slug));
    if (!raw) return null;
    const draft = JSON.parse(raw) as CommentDraft;
    if (!draft?.input || Date.now() - draft.savedAt > DRAFT_TTL_MS) return null;
    return draft.input;
  } catch {
    return null;
  }
}

export function clearDraft(slug: string): void {
  try {
    window.sessionStorage.removeItem(draftKey(slug));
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
