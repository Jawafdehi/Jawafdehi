// SPDX-License-Identifier: LicenseRef-Hippocratic-3.0
// The API this build talks to, as a full address (.env.production sets it).
//
// Its own file because only Vite fills in import.meta.env. Wrangler bundles worker.ts
// without Vite, and a Worker that reaches this line fails to start.
export const API_ORIGIN = (import.meta.env.VITE_JAWAFDEHI_API_BASE_URL || "https://api.jawafdehi.org").replace(/\/+$/, "");
