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

  it('keeps no copy of a document in the browser', async () => {
    const res = await worker.fetch(new Request(`https://jawafdehi.org/document-preview?url=${encodeURIComponent(ORIGINAL)}`), makeEnv());
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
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

describe('the type a document is sent with', () => {
  async function open(name: string, stored: string | null, { status = 200, extra = '' } = {}) {
    vi.stubGlobal('fetch', vi.fn(async () => {
      const res = new Response('<script>1</script>', { status });
      res.headers.delete('content-type');
      if (stored) res.headers.set('content-type', stored);
      return res;
    }));
    return worker.fetch(
      new Request(`https://jawafdehi.org/document-preview?url=${encodeURIComponent(`https://s3.jawafdehi.org/x/${name}`)}${extra}`),
      makeEnv(),
    );
  }

  it.each([
    ['a.html', 'text/html; charset=utf-8'],
    ['a.htm', 'text/html'],
    ['a.HTML', 'text/html'],
    ['a.svg', 'image/svg+xml'],
    ['a.xhtml', 'application/xhtml+xml'],
    ['a.xml', 'text/xml'],
    ['a.pdf.html', 'application/pdf'],
    ['a.html', 'text/plain'],
    ['a.html', null],
    ['a.docx', 'application/msword'],
    ['no-extension', 'application/pdf'],
    ['no-extension', null],
  ])('%s stored as %s is a download', async (name, stored) => {
    const res = await open(name, stored);
    expect(res.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(res.headers.get('Content-Disposition')).toMatch(/^attachment; /);
  });

  it.each([
    ['a.pdf', 'application/pdf', 'application/pdf'],
    ['A.PDF', null, 'application/pdf'],
    ['a.pdf', 'text/html', 'application/pdf'],
    ['a.md', 'text/markdown', 'text/plain; charset=utf-8'],
    ['a.markdown', 'text/html', 'text/plain; charset=utf-8'],
    ['a.TXT', 'text/html', 'text/plain; charset=utf-8'],
  ])('%s stored as %s opens as %s', async (name, stored, sent) => {
    const res = await open(name, stored);
    expect(res.headers.get('Content-Type')).toBe(sent);
    expect(res.headers.get('Content-Disposition')).toBeNull();
  });

  it.each([['a.pdf', 200], ['a.html', 200], ['a.pdf', 404]])('%s with status %s carries the fixed headers', async (name, status) => {
    const res = await open(name, 'text/html', { status });
    expect(res.status).toBe(status);
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Content-Security-Policy')).toBe("default-src 'none'; sandbox");
    if (status !== 200) expect(await res.text()).toBe('');
  });

  it('names a download in Nepali, and survives a badly encoded name', async () => {
    const res = await open('फैसला.pdf', null, { extra: '&download=1' });
    expect(res.headers.get('Content-Disposition')).toBe(`attachment; filename="_____.pdf"; filename*=UTF-8''${encodeURIComponent('फैसला.pdf')}`);
    expect((await open('100%.doc', null)).status).toBe(200);
  });
});
