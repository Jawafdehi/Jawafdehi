type DocumentPreviewUrlInput = {
  title: string;
  type: "markdown" | "pdf";
  url: string;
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

export function getDocumentProxyUrl(url: string, download = false): string {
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
export function getDocumentLinkUrl(url: string): string {
  return isOurDocument(url) ? `/document-viewer?${new URLSearchParams({ type: "file", url })}` : url;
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
export function isHumanCheck(response: Response): boolean {
  return response.headers.get("cf-mitigated") === "challenge";
}

/**
 * Where to send the reader to pass the check as a full page. It sits on the
 * checked path, so Cloudflare shows the check there; the Worker answers the
 * request that gets through by opening this document in the viewer.
 */
export function getDocumentCheckUrl(document: DocumentPreviewUrlInput): string {
  const { title, type, url } = document;
  return `/document-preview?${new URLSearchParams({ view: "1", title, type, url })}`;
}

export function getDocumentViewerUrl(document: DocumentPreviewUrlInput): string {
  const params = new URLSearchParams({
    title: document.title,
    type: document.type,
    url: document.url,
  });

  return `/document-viewer?${params.toString()}`;
}
