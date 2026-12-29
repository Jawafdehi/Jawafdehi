// SPDX-License-Identifier: Hippocratic-3.0
// How much of a document this reader gets. The API decides and says so in
// `jawafdehi:access`. Relative imports only: the Worker bundles this too.

export type AccessReason = "sign_in" | "role" | "sensitive" | "unpublished";
export interface Restriction {
  access: "closed" | "preview";
  /** Null when the API gave none, or one this page does not know. */
  reason: AccessReason | null;
}

const REASONS: readonly unknown[] = ["sign_in", "role", "sensitive", "unpublished"];

/** Null: the whole document, also when the API does not say. An unknown value counts as closed. */
export function restrictionOf(data: object | null | undefined): Restriction | null {
  const record = data as Record<string, unknown> | null | undefined;
  const access = record?.["jawafdehi:access"];
  if (access === undefined || access === "full") return null;
  const reason = record?.["jawafdehi:accessReason"];
  return {
    access: access === "preview" ? "preview" : "closed",
    reason: REASONS.includes(reason) ? (reason as AccessReason) : null,
  };
}
