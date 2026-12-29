// The Worker imports this file too, so no import.meta.env here (see api-origin.ts).
//
// Jawafdehi services that live outside this site. Pinned, not derived from
// API_BASE_URL: that resolves to "" during pre-render and to the SPA's own
// origin in the browser, and these are links people follow off the page.
export const CHAT_URL = "https://chat.jawafdehi.org";
// CIAA prosecution research.
export const RESEARCH_URL = "https://research.jawafdehi.org";
// Non-Resident Nepali research.
export const NRN_RESEARCH_URL = "https://nrn.jawafdehi.org";
