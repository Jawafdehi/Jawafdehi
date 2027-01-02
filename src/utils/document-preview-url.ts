type DocumentPreviewUrlInput = {
  title: string;
  type: "markdown" | "pdf";
  url: string;
  material?: string;
};

/**
 * Hosts the Worker's `/document-preview` proxy will fetch from: our own
 * buckets. The Worker imports this set, so the site and the proxy can never
 * disagree about which files the in-site viewer can open.
 *
 * A file anywhere else (a publisher's own server such as giwmscdnone.gov.np,
 * courtlistener, sec.gov) gets a 403 from the proxy, and the browser can't
 * fetch it directly either (no CORS, and the CSP's connect-src). Such files
 * are linked to directly instead of opening a viewer that can only fail.
 */
export const DOCUMENT_PREVIEW_ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  "ngm-store.jawafdehi.org",
  "s3.jawafdehi.org",
]);

function isAbsoluteHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/** A build without files. `?.` because the Worker bundles this file without Vite. */
export const NO_FILES = import.meta.env?.VITE_NO_FILES === "true";

const FILE_HOSTS: ReadonlySet<string> = new Set([...DOCUMENT_PREVIEW_ALLOWED_HOSTS, "private-originals.jawafdehi.org"]);

// The API serves the CMS's files itself: under its public name, and under this build's own.
const API_HOSTS = ["https://api.jawafdehi.org", import.meta.env?.VITE_JAWAFDEHI_API_BASE_URL].map((origin) =>
  origin && isAbsoluteHttpUrl(origin) ? new URL(origin).hostname : "",
);

/** Whether `url` is a file of ours that this build doesn't have. Always false in an ordinary build. */
export function isMissingFile(url: string | null | undefined): boolean {
  if (!NO_FILES || !url) return false;
  try {
    // A relative address is this site's own file, and it is there.
    const { hostname, pathname } = new URL(url.trim());
    return FILE_HOSTS.has(hostname) || (API_HOSTS.includes(hostname) && /^\/(documents|media)\//.test(pathname));
  } catch {
    return false;
  }
}

/** Whether the in-site viewer can load `url` (through the proxy, or same-origin). */
export function canPreviewDocument(url: string): boolean {
  if (!isAbsoluteHttpUrl(url)) return true;

  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      DOCUMENT_PREVIEW_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

/** `material`: the record (`<source>/<id>`) whose redacted PDF this is. Our own files open only that way. */
export function getDocumentProxyUrl(url: string, download = false, material?: string): string {
  if (material) return `/document-preview?${new URLSearchParams({ material, ...(download && { download: "1" }) })}`;
  // Relative URLs are same-origin already. A host the proxy refuses would only
  // turn into a 403, so the viewer's open/download links go to the original.
  if (!isAbsoluteHttpUrl(url) || !canPreviewDocument(url)) return url;

  const params = new URLSearchParams({ url });
  if (download) params.set("download", "1");

  return `/document-preview?${params.toString()}`;
}

// What the file hosts serve to everyone, documents or not.
const OPEN_MEDIA = /\.(webp|png|jpe?g|gif|svg|ico|avif|mp4|webm|mp3|m4a|vtt)$/i;

/** Whether `url` is a document on one of our own file hosts. */
export function isOurDocument(url: string): boolean {
  return isAbsoluteHttpUrl(url) && canPreviewDocument(url) && !OPEN_MEDIA.test(new URL(url).pathname);
}

/**
 * The href for a plain link to a file. A document of ours goes through
 * /document-viewer, which opens it, or says why it can't be opened; the file
 * host itself can only answer with a bare error page. Anything else is linked
 * to directly.
 */
export function getDocumentLinkUrl(url: string, material?: string): string {
  if (material) return `/document-viewer?${new URLSearchParams({ type: "file", material })}`;
  return isOurDocument(url) || isMissingFile(url) ? `/document-viewer?${new URLSearchParams({ type: "file", url })}` : url;
}

/** The first of these links that leads to someone else's site: the publisher's own copy or page. */
export function publisherUrl(...urls: Array<string | null | undefined>): string | undefined {
  return urls.find((url): url is string => {
    if (!url || !isAbsoluteHttpUrl(url)) return false;
    try {
      return !/(^|\.)jawafdehi\.org$/i.test(new URL(url).hostname);
    } catch {
      return false;
    }
  });
}

/**
 * Whether Cloudflare answered with its human check instead of the file. A
 * fetch() can't show that page; the header is how Cloudflare marks it:
 * developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response/
 */
function isHumanCheck(response: Response): boolean {
  return response.headers.get("cf-mitigated") === "challenge";
}

/** Why a file was refused, and what the reader can do about it. */
export type Refusal =
  | { why: "closed" }
  /** A build without files. */
  | { why: "missing" }
  | { why: "check" }
  /** Original files need an account. */
  | { why: "sign-in" }
  /** Signed in, but the sign-in could not be kept: doing it again does not help. */
  | { why: "no-token" }
  /** Too many pages: the site's own check, on its own page. */
  | { why: "pages" }
  /** The day's documents are used up; signing in opens more. */
  | { why: "documents"; limit: number }
  /** Many documents went to this internet address today; signing in opens more. */
  | { why: "address" }
  /** The same for a signed-in reader, who can only wait. Seconds. */
  | { why: "signed-in"; retryAfter: number };

/** Null when the file was not refused: it is open, missing or broken. */
export function refusalOf(response: Response): Refusal | null {
  if (isHumanCheck(response)) return { why: "check" };
  if (response.status !== 403 && response.status !== 429) return null;
  // Set by the Worker's visitor limits. A 403 without it is a closed file.
  const which = response.headers.get("X-Visitor-Limit");
  if (response.status === 403 && !which) return { why: "closed" };
  const limit = Number(response.headers.get("X-Visitor-Limit-Documents"));
  const retryAfter = Number(response.headers.get("Retry-After"));
  if (which === "sign-in" || which === "no-token") return { why: which };
  if (which === "address") return { why: "address" };
  if (which === "documents" && limit > 0) return { why: "documents", limit };
  if (which === "signed-in" && retryAfter > 0) return { why: "signed-in", retryAfter };
  return { why: "pages" };
}

/**
 * Where to send the reader to pass the check as a full page. It sits on the
 * checked path, so Cloudflare shows the check there; the Worker answers the
 * request that gets through by opening this document in the viewer.
 */
export function getDocumentCheckUrl(document: DocumentPreviewUrlInput): string {
  const { title, type, url, material } = document;
  return `/document-preview?${new URLSearchParams({ view: "1", title, type, ...(material ? { material } : { url }) })}`;
}

export function getDocumentViewerUrl(document: DocumentPreviewUrlInput): string {
  const params = new URLSearchParams({
    title: document.title,
    type: document.type,
    ...(document.material ? { material: document.material } : { url: document.url }),
  });

  return `/document-viewer?${params.toString()}`;
}

/** How many documents this reader can still open today. */
export type DocumentsLeft = { left: number; limit: number; signedIn: boolean };

/** From the Worker's headers on a document, or on /documents-left. Null where nothing is counted. */
export function documentsLeftOf(response: Response): DocumentsLeft | null {
  const left = response.headers.get("X-Documents-Left");
  const limit = Number(response.headers.get("X-Documents-Limit"));
  if (!response.ok || !left || !/^\d+$/.test(left) || !(limit > 0)) return null;
  return { left: Number(left), limit, signedIn: response.headers.get("X-Documents-Signed-In") === "1" };
}
