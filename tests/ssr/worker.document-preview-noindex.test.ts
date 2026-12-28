// SPDX-License-Identifier: Hippocratic-3.0
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

import worker from '../../worker';

// /document-preview proxies ORIGINAL source files (court orders, charge sheets,
// scans) from the buckets and serves them under jawafdehi.org, the one host the
// zone-wide Cloudflare noindex rule exempts. Originals can carry private data,
// so the response itself must say noindex. It used to carry no robots header at
// all: the proxy builds fresh headers and dropped the bucket's own.

const ORIGINAL = 'https://ngm-store.jawafdehi.org/uploads/ciaa/press-releases/files/1235.pdf';

function makeEnv() {
  return {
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
      new Request(`https://jawafdehi.org/document-preview?url=${encodeURIComponent(ORIGINAL)}${extra}`),
      makeEnv(),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow, noarchive');
  });

  const serve = (type: string, status = 200) =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response('body', { status, headers: { 'content-type': type } })));
  const open = (target: string) =>
    worker.fetch(new Request(`https://jawafdehi.org/document-preview?url=${encodeURIComponent(target)}`), makeEnv());

  it.each(['text/html; charset=utf-8', 'image/svg+xml', 'application/xhtml+xml', 'application/pdfx', ''])(
    'sends a file the viewer does not show as a download (%s)',
    async (type) => {
      serve(type);
      const res = await open('https://s3.jawafdehi.org/x/page.html');
      expect(res.headers.get('Content-Type')).toBe('application/octet-stream');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(res.headers.get('Content-Disposition')).toMatch(/^attachment; filename="page\.html"/);
    },
  );

  it.each(['application/pdf', 'text/markdown; charset=utf-8', 'text/plain'])('shows %s in the browser, and keeps no copy', async (type) => {
    serve(type);
    const res = await open(ORIGINAL);
    expect(res.headers.get('Content-Type')).toBe(type);
    expect(res.headers.get('Content-Disposition')).toBeNull();
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('names a download in Nepali, and survives a badly encoded name', async () => {
    serve('application/msword');
    const res = await open('https://s3.jawafdehi.org/x/फैसला.doc');
    expect(res.headers.get('Content-Disposition')).toBe(
      `attachment; filename="_____.doc"; filename*=UTF-8''${encodeURIComponent('फैसला.doc')}`,
    );
    expect((await open('https://s3.jawafdehi.org/x/100%.doc')).status).toBe(200);
  });

  it("does not pass on the storage's error page", async () => {
    serve('text/html', 404);
    const res = await open(ORIGINAL);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe('');
  });

  it('opens the viewer on the same document after the human check', async () => {
    const res = await worker.fetch(
      new Request(`https://jawafdehi.org/document-preview?${new URLSearchParams({ view: '1', title: 'क & ख', type: 'pdf', url: ORIGINAL })}`),
      makeEnv(),
    );
    expect(res.status).toBe(303);
    const to = new URL(res.headers.get('Location')!, 'https://jawafdehi.org');
    expect(to.origin + to.pathname).toBe('https://jawafdehi.org/document-viewer');
    expect(Object.fromEntries(to.searchParams)).toEqual({ title: 'क & ख', type: 'pdf', url: ORIGINAL });
    expect(fetch).not.toHaveBeenCalled();
  });

  // The site decides what to preview from the same host set the proxy uses
  // (src/utils/document-preview-url.ts), so pin the proxy's side of it.
  it.each([
    'https://s3.jawafdehi.org/case_uploads/report.pdf',
    ORIGINAL,
  ])('proxies a file on our own bucket (%s)', async (target) => {
    const res = await worker.fetch(
      new Request(`https://jawafdehi.org/document-preview?url=${encodeURIComponent(target)}`),
      makeEnv(),
    );
    expect(res.status).toBe(200);
  });

  it.each([
    'https://giwmscdnone.gov.np/media/pdf_upload/report.pdf',
    'http://s3.jawafdehi.org/case_uploads/report.pdf',
  ])('refuses any other host (%s)', async (target) => {
    const res = await worker.fetch(
      new Request(`https://jawafdehi.org/document-preview?url=${encodeURIComponent(target)}`),
      makeEnv(),
    );
    expect(res.status).toBe(403);
  });
});

describe('the record of an opened document', () => {
  const READER = { 'CF-Connecting-IP': '203.0.113.9', 'CF-IPCountry': 'NP', 'User-Agent': 'Mozilla/5.0', Cookie: 'a=secret', Authorization: 'Bearer t' };

  async function openFile({ method = 'GET', status = 200, api = async () => new Response(null, { status: 204 }), secret = 's3cret' } = {}) {
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (!url.includes('/internal/document-opened/')) return new Response('%PDF', { status, headers: { 'content-type': 'application/pdf', 'content-length': '4' } });
      calls.push([url, init]);
      return api();
    }));
    const waiting: Promise<unknown>[] = [];
    const res = await worker.fetch(
      new Request(`https://jawafdehi.org/document-preview?url=${encodeURIComponent(ORIGINAL)}`, { method, headers: READER }),
      { ...makeEnv(), EDGE_SSR_API_SECRET: secret },
      { waitUntil: (p: Promise<unknown>) => void waiting.push(p) },
    );
    await Promise.all(waiting);
    return { res, calls };
  }

  it('reports one file sent, without cookies or tokens', async () => {
    const { calls } = await openFile();
    expect(calls).toHaveLength(1);
    const [url, init] = calls[0];
    expect(url).toBe('https://api.jawafdehi.org/api/internal/document-opened/');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', 'X-Jawafdehi-Edge-Secret': 's3cret' });
    expect(JSON.parse(String(init.body))).toEqual({
      url: ORIGINAL, download: false, bytes: 4, client_ip: '203.0.113.9', country: 'NP', user_agent: 'Mozilla/5.0',
    });
  });

  it.each([{ method: 'HEAD' }, { status: 404 }])('reports nothing when no file was sent (%o)', async (how) => {
    expect((await openFile(how)).calls).toHaveLength(0);
  });

  it.each([
    { api: async () => new Response(null, { status: 503 }) },
    { api: async () => { throw new Error('down'); } },
    { secret: '' },
  ])('still sends the file when it cannot be recorded, and says so without details', async (how) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { res } = await openFile(how as Parameters<typeof openFile>[0]);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('%PDF');
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.join(' ')).not.toMatch(/203\.0|1235\.pdf|s3cret/);
    log.mockRestore();
  });
});
