// The browser's token for thumbs-up on consultation issues. There is no sign-in
// for support: one per browser, kept in localStorage. The API stores only a keyed
// hash of it. Clearing storage gives a new token (and a new vote); the API's
// per-address rate limit only slows that down, so the count is a signal, not a petition.

const KEY = "consultation-supporter";
const VALID = /^[A-Za-z0-9-]{16,64}$/;

let fallback: string | null = null;

function randomToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** This browser's token, made on first use. Without storage, one per page load. */
export function supporterToken(): string {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved && VALID.test(saved)) return saved;
    const token = randomToken();
    window.localStorage.setItem(KEY, token);
    return token;
  } catch {
    fallback ??= randomToken();
    return fallback;
  }
}

/** The support target for an issue the public raised; listed problems use their code ("NRN-12"). */
export const publicIssueTarget = (id: number) => `issue-${id}`;
