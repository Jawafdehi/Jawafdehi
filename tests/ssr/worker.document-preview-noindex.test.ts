// SPDX-License-Identifier: Hippocratic-3.0
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

import worker from '../../worker';

// /document-preview proxies ORIGINAL source files (court orders, charge sheets,
// scans) from the buckets and serves them under jawafdehi.org, the one host the
// zone-wide Cloudflare noindex rule exempts. Originals can carry private data,
// so the response itself must say noindex. It used to carry no robots header at
// all: the proxy builds fresh headers and dropped the bucket's own.

const ORIGINAL = 'https://ngm-store.jawafdehi.org/uploads/ciaa/press-releases/files/1235.pdf';
const VISITOR = { 'CF-Connecting-IP': '192.0.2.10' };

/** Files are served only to a visitor who is counted (worker/visitor-limits.ts). */
function makeEnv() {
  const within = async () => ({ over: null, retryAfter: 0, fresh: true, left: 4 });
  return {
    VISITOR_LIMITS: 'on',
    TURNSTILE_SITE_KEY: 'test-site-key',
    TURNSTILE_SECRET_KEY: 'test-secret',
    VISITOR_LIMIT_NO_COOKIE: '5/10/30',
    VISITOR_DOCUMENTS: '5',
    VISITOR_DOCUMENTS_ADDRESS: '100',
    VISITOR_COUNTER: { idFromName: (name: string) => name, get: () => ({ hit: within, open: within, giveBack: async () => {} }) },
    ASSETS: {
      fetch: async () => new Response('<!doctype html><html><head></head><body></body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    },
  };
}

beforeEach(() => {
  vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined } });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('%PDF-1.7', {
      status: 200,
      // The bucket's own header, which the proxy must not depend on.
      headers: { 'content-type': 'application/pdf', 'x-robots-tag': 'noindex' },
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('/document-preview', () => {
  it.each(['', '&download=1'])('marks an original document noindex, nofollow, noarchive (%s)', async (extra) => {
    const res = await worker.fetch(
      new Request(`https://jawafdehi.org/document-preview?url=${encodeURIComponent(ORIGINAL)}${extra}`, { headers: VISITOR }),
      makeEnv(),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow, noarchive');
  });

  // The site decides what to preview from the same host set the proxy uses
  // (src/utils/document-preview-url.ts), so pin the proxy's side of it.
  it.each([
    'https://s3.jawafdehi.org/case_uploads/report.pdf',
    ORIGINAL,
  ])('proxies a file on our own bucket (%s)', async (target) => {
    const res = await worker.fetch(
      new Request(`https://jawafdehi.org/document-preview?url=${encodeURIComponent(target)}`, { headers: VISITOR }),
      makeEnv(),
    );
    expect(res.status).toBe(200);
  });

  it.each([
    'https://giwmscdnone.gov.np/media/pdf_upload/report.pdf',
    'http://s3.jawafdehi.org/case_uploads/report.pdf',
  ])('refuses any other host (%s)', async (target) => {
    const res = await worker.fetch(
      new Request(`https://jawafdehi.org/document-preview?url=${encodeURIComponent(target)}`, { headers: VISITOR }),
      makeEnv(),
    );
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('Documents are closed');
  });
});
