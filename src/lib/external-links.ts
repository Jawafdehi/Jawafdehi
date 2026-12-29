// Jawafdehi services that live outside this site. Pinned, not derived from
// API_BASE_URL: that resolves to "" during pre-render and to the SPA's own
// origin in the browser, and these are links people follow off the page.
export const CHAT_URL = "https://chat.jawafdehi.org";
// The API this build talks to, as a full address (.env.production sets it).
export const API_ORIGIN = (import.meta.env.VITE_JAWAFDEHI_API_BASE_URL || "https://api.jawafdehi.org").replace(/\/+$/, "");
export const API_DOCS_URL = `${API_ORIGIN}/api/swagger/`;
// CIAA prosecution research.
export const RESEARCH_URL = "https://research.jawafdehi.org";
// Non-Resident Nepali research.
export const NRN_RESEARCH_URL = "https://nrn.jawafdehi.org";
