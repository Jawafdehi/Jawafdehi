// SPDX-License-Identifier: Hippocratic-3.0
// GET /reader-api/materials/<source>/<ident>[/content]: one document, read from the
// API with the reader's own sign-in. The page asks for it only after the shared page
// has loaded and said that the document is closed or shortened (MaterialProfile.tsx).
//
// The answer belongs to one person: it is never cached, here or anywhere, and this
// route never goes through EdgePages, whose pages are shared.

import { encodeMaterialTail, isMaterialTail } from '../src/lib/material-meta';
import { readerToken, type VisitorLimitsEnv } from './visitor-limits';

export const READER_API_PREFIX = '/reader-api/materials/';
const TIMEOUT_MS = 15_000;
const PRIVATE = {
  'Cache-Control': 'private, no-store',
  Vary: 'Cookie',
  'X-Robots-Tag': 'noindex',
  'X-Content-Type-Options': 'nosniff',
};

/** Other API routes under a document's address. Reading a document is all this route does. */
const NOT_A_DOCUMENT = new Set(['content', 'search', 'file', 'original-file', 'original-transcript', 'og-card.jpg']);

/** The API path for a request path, or null when it is not a document or its content. */
export function readerApiPath(pathname: string): string | null {
  let tail: string;
  try {
    // Decoded as a whole, so an encoded slash is checked like a plain one.
    tail = decodeURIComponent(pathname.slice(READER_API_PREFIX.length)).replace(/\/$/, '');
  } catch {
    return null;
  }
  const content = tail.endsWith('/content');
  if (content) tail = tail.slice(0, -'/content'.length);
  // eslint-disable-next-line no-control-regex
  if (!isMaterialTail(tail) || /[\x00-\x1f\x7f]/.test(tail)) return null;
  if (NOT_A_DOCUMENT.has(tail.split('/').pop()!)) return null;
  return `/materials/${encodeMaterialTail(tail)}${content ? '/content' : ''}`;
}

export async function handleReaderApi(request: Request, env: VisitorLimitsEnv, apiBase: string): Promise<Response> {
  const refuse = (status: number) => new Response(null, { status, headers: PRIVATE });
  if (request.method !== 'GET') return refuse(405);
  const url = new URL(request.url);
  const path = readerApiPath(url.pathname);
  if (!path) return refuse(404);
  const token = await readerToken(request, env);
  if (!token) return refuse(401);
  try {
    const answer = await fetch(`${apiBase}${path}${path.endsWith('/content') ? url.search : ''}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // Only the body and its type: no header of the API's may make this cacheable.
    if (answer.status !== 200) return refuse(answer.status >= 400 ? answer.status : 404);
    return new Response(answer.body, { headers: { ...PRIVATE, 'Content-Type': 'application/json; charset=utf-8' } });
  } catch (err) {
    console.warn('[reader-api] not answered', String((err as Error)?.name ?? 'error'));
    return refuse(503);
  }
}
