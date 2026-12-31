// SPDX-License-Identifier: Hippocratic-3.0
// Tells the page that a reader is signed in, so that it can offer to sign out: the
// cookie that signs them in is hidden from scripts. It says only "1" and opens nothing.
// The Worker sets and clears it (worker/visitor-limits.ts). No imports: it bundles this.

export const SIGNED_IN_COOKIE = "signed-in";

export const isSignedIn = (cookies: string): boolean =>
  cookies.split(";").some((cookie) => cookie.trim() === `${SIGNED_IN_COOKIE}=1`);
