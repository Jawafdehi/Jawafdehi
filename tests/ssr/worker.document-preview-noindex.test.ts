// SPDX-License-Identifier: Hippocratic-3.0
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

import { signPass } from '../../worker/visitor-limits';
import { READER_TOKEN, readerCookie } from '../support/reader-cookie';
import { fetchSettled } from '../support/settled-worker';

// /document-preview proxies ORIGINAL source files (court orders, charge sheets,
// scans) from the buckets and serves them under jawafdehi.org, the one host the
// zone-wide Cloudflare noindex rule exempts. Originals can carry private data,
// so the response itself must say noindex. It used to carry no robots header at
// all: the proxy builds fresh headers and dropped the bucket's own.

const ORIGINAL = 'https://ngm-store.jawafdehi.org/uploads/ciaa/press-releases/files/1235.pdf';
/** Signed in: nobody else gets a file. */
let VISITOR: Record<string, string>;

/** The file host's ETag, unless the answer has its own. */
function withTag(res: Response) {
  if (!res.headers.has('ETag')) res.headers.set('ETag', '"tag-1"');
  return res;
}

/** The API names the record's file; every other request goes to `rest`. */
function stubFetch(rest: (url: string, init: RequestInit) => Promise<Response>, file = ORIGINAL) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) =>
    url.endsWith('/internal/open-file/') ? Response.json({ url: file, etag: 'tag-1', first_page: btoa('+page') }) : withTag(await rest(url, init))));
}

/** Files are served only to a visitor who is counted (worker/visitor-limits.ts). */
function makeEnv() {
  const within = async () => ({ over: null, retryAfter: 0, fresh: true, left: 4 });
  return {
    DOCUMENTS: 'open',
    EDGE_SSR_API_SECRET: 'edge',
    READER_SIGN_IN: 'on',
    VISITOR_LIMITS: 'on',
    TURNSTILE_SITE_KEY: 'test-site-key',
    TURNSTILE_SECRET_KEY: 'test-secret',
    VISITOR_LIMIT_NO_COOKIE: '5/10/30',
    VISITOR_LIMIT_NEW: '20/100/500',
    VISITOR_LIMIT_NEW_ADDRESS: '20/100/500',
    VISITOR_LIMIT_CHECKED: '20/100/500',
    VISITOR_LIMIT_CHECKED_ADDRESS: '20/100/500',
    VISITOR_LIMIT_WITHOUT_CHECK: '20/100/500',
    VISITOR_LIMIT_SIGNED_IN: '20/100/500',
    VISITOR_DOCUMENTS_SIGNED_IN: '20',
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

beforeEach(async () => {
  VISITOR = { 'CF-Connecting-IP': '192.0.2.10', Cookie: await readerCookie('test-secret') };
  vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined } });
  stubFetch(async () => new Response('%PDF-1.7', {
    status: 200,
    // The bucket's own header, which the proxy must not depend on.
    headers: { 'content-type': 'application/pdf', 'x-robots-tag': 'noindex' },
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('/document-preview', () => {
  it.each(['', '&download=1'])('marks an original document noindex, nofollow, noarchive (%s)', async (extra) => {
    const res = await fetchSettled(
      new Request(`https://jawafdehi.org/document-preview?material=laws%2F1${extra}`, { headers: VISITOR }),
      makeEnv(),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow, noarchive');
  });

  it('keeps no copy of a document in the browser', async () => {
    const res = await fetchSettled(new Request(`https://jawafdehi.org/document-preview?material=laws%2F1`, { headers: VISITOR }), makeEnv());
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it.each(['jawafdehi.org.np', 'www.jawafdehi.org.np', 'jawafdehi.example.workers.dev', 'jawafdehi.org.example.com'])(
    'answers on jawafdehi.org only (%s)',
    async (host) => {
      for (const query of ['material=laws%2F1', 'view=1&type=pdf&material=laws%2F1']) {
        for (const path of ['/document-preview', '/document-preview/']) {
          const res = await fetchSettled(new Request(`https://${host}${path}?${query}`, { headers: VISITOR }), makeEnv());
          expect([res.status, res.headers.get('Cache-Control'), res.headers.get('Location')]).toEqual([404, 'no-store', null]);
        }
      }
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('opens the viewer on the same document after the human check', async () => {
    const res = await fetchSettled(
      new Request(`https://jawafdehi.org/document-preview?${new URLSearchParams({ view: '1', title: 'क & ख', type: 'pdf', material: 'laws/1' })}`),
      makeEnv(),
    );
    expect(res.status).toBe(303);
    const to = new URL(res.headers.get('Location')!, 'https://jawafdehi.org');
    expect(to.origin + to.pathname).toBe('https://jawafdehi.org/document-viewer');
    expect(Object.fromEntries(to.searchParams)).toEqual({ title: 'क & ख', type: 'pdf', material: 'laws/1' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('asks the API by record, and sends the file it names', async () => {
    const res = await fetchSettled(new Request('https://jawafdehi.org/document-preview?material=laws%2F1', { headers: VISITOR }), makeEnv());
    expect(await res.text()).toBe('%PDF-1.7+page');
    const [[asked, init], [file]] = vi.mocked(fetch).mock.calls;
    expect([asked, init!.method, init!.body]).toEqual(['https://api.jawafdehi.org/api/internal/open-file/', 'POST', '{"material":"laws/1"}']);
    expect(init!.headers).toEqual({ 'Content-Type': 'application/json', 'X-Jawafdehi-Edge-Secret': 'edge', Authorization: `Bearer ${READER_TOKEN}` });
    expect(file).toBe(ORIGINAL);
  });

  it.each([`url=${encodeURIComponent(ORIGINAL)}`, `url=${encodeURIComponent(ORIGINAL)}&download=1`, 'material=', ''])(
    'opens nothing by address, and asks nobody (%s)',
    async (query) => {
      const res = await fetchSettled(new Request(`https://jawafdehi.org/document-preview?${query}`, { headers: VISITOR }), makeEnv());
      expect(res.status).toBe(403);
      expect(await res.text()).toContain('Documents are closed for the moment.');
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('takes the file from the API alone when an address is given too', async () => {
    const other = encodeURIComponent('https://s3.jawafdehi.org/other.pdf');
    await fetchSettled(new Request(`https://jawafdehi.org/document-preview?material=laws%2F1&url=${other}`, { headers: VISITOR }), makeEnv());
    expect(vi.mocked(fetch).mock.calls[1][0]).toBe(ORIGINAL);
  });

  const yes = (url: unknown, status = 200, etag: unknown = 'tag-1', first_page: unknown = btoa('+page')) => async () =>
    Response.json({ url, etag, first_page }, { status });
  it.each<[string, () => Promise<Response>, string?]>([
    ['a no', async () => new Response(null, { status: 404 })],
    ['an error', yes(ORIGINAL, 500)],
    ['a server that is starting', yes(ORIGINAL, 503)],
    ['a 2xx that is not a 200', yes(ORIGINAL, 202)],
    ['no answer', async () => { throw new Error('timed out'); }],
    ['no JSON', async () => new Response('<html>')],
    ['no address', yes(undefined)],
    ['no ETag', yes(ORIGINAL, 200, null)],
    ['an empty ETag', yes(ORIGINAL, 200, '')],
    ['no first page', yes(ORIGINAL, 200, 'tag-1', null)],
    ['an empty first page', yes(ORIGINAL, 200, 'tag-1', '')],
    ['a first page that is not base64', yes(ORIGINAL, 200, 'tag-1', '%%%')],
    ['another host', yes('https://evil.example/1.pdf')],
    ['the private host', yes('https://private-originals.jawafdehi.org/case_uploads/1.pdf')],
    ['no https', yes('http://s3.jawafdehi.org/1.pdf')],
    ['no shared secret', yes(ORIGINAL), ''],
  ])('is closed on %s from the API: no file, no record of an opening', async (_, api, secret = 'edge') => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const stub = vi.fn((_url: string) => api());
    vi.stubGlobal('fetch', stub);
    const waitUntil = vi.fn();
    const res = await fetchSettled(
      new Request('https://jawafdehi.org/document-preview?material=laws%2F1', { headers: VISITOR }),
      { ...makeEnv(), EDGE_SSR_API_SECRET: secret },
      { waitUntil },
    );
    expect([res.status, res.headers.get('X-Visitor-Limit'), res.headers.get('Cache-Control')]).toEqual([403, null, 'no-store']);
    expect(await res.text()).toContain('Documents are closed for the moment.');
    expect(stub.mock.calls.every(([url]) => url.endsWith('/internal/open-file/'))).toBe(true);
    expect(waitUntil).not.toHaveBeenCalled();
    expect(log.mock.calls.join(' ')).not.toMatch(/laws|1235|edge|bearer/);
    log.mockRestore();
  });
});

describe('a reader who is not signed in', () => {
  const ask = (Cookie: string, env = makeEnv()) =>
    fetchSettled(new Request('https://jawafdehi.org/document-preview?material=laws%2F1', { headers: { ...VISITOR, Cookie, Authorization: 'Bearer x' } }), env);

  it('gets the sign-in page and no file, and the API is not asked', async () => {
    const [id, now] = ['a'.repeat(32), Date.now()];
    const member = { level: 'member', id, account: 'person-a' } as const;
    const [pass, token] = VISITOR.Cookie.split('; ');
    const cookies = {
      none: '',
      new: await signPass('test-secret', { level: 'new', id }, now),
      few: await signPass('test-secret', { level: 'few', id }, now),
      checked: await signPass('test-secret', { level: 'checked', id }, now),
      'checked, with a sign-in': `${await signPass('test-secret', { level: 'checked', id }, now)}; ${token}`,
      expired: await readerCookie('test-secret', 'c', now - 2 * 86_400_000),
      forged: await readerCookie('another-secret'),
      'without the sign-in': pass,
      "another account's sign-in": `${await signPass('test-secret', member, now)}; ${token}`,
    };
    for (const [name, cookie] of Object.entries(cookies)) {
      const res = await ask(cookie);
      expect([name, res.status, res.headers.get('X-Visitor-Limit'), res.headers.get('Cache-Control')]).toEqual([name, 403, 'sign-in', 'no-store']);
      const html = await res.text();
      expect(html).toContain('Sign in to open this document');
      expect(html).toContain('href="/sign-in?next=%2Fdocument-preview%3Fmaterial%3Dlaws%252F1"');
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('gets the same page when the API does not accept the sign-in, and no token is shown or logged', async () => {
    const logs = (['warn', 'error'] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => undefined));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })));
    const res = await ask(VISITOR.Cookie);
    expect([res.status, res.headers.get('X-Visitor-Limit')]).toEqual([403, 'sign-in']);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.stringify([...res.headers]) + (await res.text()) + logs.map((log) => log.mock.calls.join()).join()).not.toContain(READER_TOKEN);
    logs.forEach((log) => log.mockRestore());
  });

  it('is told that documents are closed where nobody can sign in', async () => {
    const res = await ask(VISITOR.Cookie, { ...makeEnv(), READER_SIGN_IN: 'off' });
    expect([res.status, res.headers.get('X-Visitor-Limit')]).toEqual([403, null]);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('the first page attached to a file', () => {
  const ask = (init: RequestInit = {}) =>
    fetchSettled(new Request('https://jawafdehi.org/document-preview?material=laws%2F1', { ...init, headers: { ...VISITOR, ...init.headers } }), makeEnv());
  const file = (body: BodyInit) => stubFetch(async () => new Response(body, { headers: { 'Content-Length': '4' } }));

  it.each([{}, { headers: { Range: 'bytes=0-1' } }])('comes after the whole file, and is in the length (%o)', async (init) => {
    file('%PDF');
    const res = await ask(init);
    expect([res.status, res.headers.get('Content-Length'), res.headers.get('Accept-Ranges')]).toEqual([200, '9', 'none']);
    expect(await res.text()).toBe('%PDF+page');
    expect(new Headers(vi.mocked(fetch).mock.calls[1][1]!.headers).has('Range')).toBe(false);
  });

  it('is in the length for HEAD, and no file is read', async () => {
    const cancel = vi.fn();
    file(new ReadableStream({ cancel }));
    const res = await ask({ method: 'HEAD' });
    expect([res.headers.get('Content-Length'), await res.text()]).toEqual(['9', '']);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('is not sent after a file that breaks off', async () => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let chunks = 0;
    file(new ReadableStream({ pull: (c) => (chunks++ ? c.error(new Error('cut')) : c.enqueue(new TextEncoder().encode('%P'))) }));
    await expect((await ask()).text()).rejects.toThrow('cut');
    log.mockRestore();
  });
});

describe('a file that is not the checked one', () => {
  it.each<[string, ResponseInit]>([
    ['other bytes', { headers: { ETag: '"tag-2"' } }],
    ['an ETag without quotes', { headers: { ETag: 'tag-1' } }],
    ['an empty ETag', { headers: { ETag: '' } }],
    ['a redirect', { status: 302, headers: { Location: 'https://evil.example/1.pdf', ETag: '"tag-1"' } }],
    ['a part of the file', { status: 206, headers: { ETag: '"tag-1"' } }],
  ])('is not sent, and not recorded: %s', async (_, init) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    stubFetch(async () => new Response('SECRET', init));
    const waitUntil = vi.fn();
    const res = await fetchSettled(new Request('https://jawafdehi.org/document-preview?material=laws%2F1', { headers: VISITOR }), makeEnv(), { waitUntil });
    expect([res.status, res.headers.get('Location')]).toEqual([403, null]);
    expect(await res.text()).not.toContain('SECRET');
    expect(waitUntil).not.toHaveBeenCalled();
    expect(vi.mocked(fetch).mock.calls).toHaveLength(2);
    expect(vi.mocked(fetch).mock.calls[1][1]).toMatchObject({ redirect: 'manual' });
    log.mockRestore();
  });

  it('is sent with the weak form of the same ETag', async () => {
    stubFetch(async () => new Response('%PDF', { headers: { ETag: 'W/"tag-1"' } }));
    expect((await fetchSettled(new Request('https://jawafdehi.org/document-preview?material=laws%2F1', { headers: VISITOR }), makeEnv())).status).toBe(200);
  });
});

describe('the record of an opened document', () => {
  const READER = { 'CF-Connecting-IP': '203.0.113.9', 'CF-IPCountry': 'NP', 'User-Agent': 'Mozilla/5.0', Cookie: 'a=secret', Authorization: 'Bearer t' };

  async function openFile({ method = 'GET', status = 200, api = async () => new Response(null, { status: 204 }), secret = 's3cret', cookie = '' } = {}) {
    const calls: [string, RequestInit][] = [];
    stubFetch(async (url, init) => {
      if (!url.includes('/internal/document-opened/')) return new Response('%PDF', { status, headers: { 'content-type': 'application/pdf', 'content-length': '4' } });
      calls.push([url, init]);
      return api();
    });
    const waiting: Promise<unknown>[] = [];
    const res = await fetchSettled(
      new Request(`https://jawafdehi.org/document-preview?material=laws%2F1`, { method, headers: { ...READER, Cookie: cookie || VISITOR.Cookie } }),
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
      url: ORIGINAL, download: false, bytes: 4, client_ip: '203.0.113.9', country: 'NP', user_agent: 'Mozilla/5.0', user_sub: 'person-c',
    });
  });

  it('names the account of a signed-in reader, and not the number of the pass', async () => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { res, calls } = await openFile();
    const sent = JSON.parse(String(calls[0][1].body));
    expect(sent.user_sub).toBe('person-c');
    expect(sent).not.toHaveProperty('visitor');
    // The reader is told nothing about it.
    expect(JSON.stringify([...res.headers]) + (await res.text()) + log.mock.calls.join()).not.toContain('person-c');
    log.mockRestore();
  });

  it.each([{ method: 'HEAD' }, { status: 404 }])('reports nothing when no file was sent (%o)', async (how) => {
    expect((await openFile(how)).calls).toHaveLength(0);
  });

  it.each([
    ['another host', 'https://jawafdehi.org.np', {}, '', 404],
    ['the way back from the check', 'https://jawafdehi.org', {}, '&view=1', 303],
    ['a refused visitor', 'https://jawafdehi.org', { over: 'day', retryAfter: 60, fresh: false, left: 0 }, '', 429],
    ['a broken counter', 'https://jawafdehi.org', null, '', 503],
  ])('reports nothing for %s', async (_, site, verdict, extra, status) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const answer = async () => {
      if (!verdict) throw new Error('down');
      return { over: null, retryAfter: 0, fresh: true, left: 4, ...verdict };
    };
    const env = { ...makeEnv(), EDGE_SSR_API_SECRET: 's3cret', VISITOR_COUNTER: { idFromName: (name: string) => name, get: () => ({ hit: answer, open: answer, giveBack: async () => {} }) } };
    const waitUntil = vi.fn();
    const res = await fetchSettled(new Request(`${site}/document-preview?material=laws%2F1${extra}`, { headers: { ...READER, Cookie: VISITOR.Cookie } }), env as never, { waitUntil });
    expect([res.status, waitUntil.mock.calls.length, vi.mocked(fetch).mock.calls.length]).toEqual([status, 0, 0]);
    vi.restoreAllMocks();
  });

  it('sends the whole file while the record is still on its way, and leaves out the query', async () => {
    let body = '';
    stubFetch((url, init) => {
      if (!url.includes('/internal/document-opened/')) return Promise.resolve(new Response('%PDF'));
      body = String(init.body);
      return new Promise(() => {}); // the API never answers
    }, `${ORIGINAL}?signature=x#page=2`);
    const waitUntil = vi.fn();
    const res = await fetchSettled(
      new Request(`https://jawafdehi.org/document-preview?material=laws%2F1`, { headers: { ...READER, Cookie: VISITOR.Cookie } }),
      { ...makeEnv(), EDGE_SSR_API_SECRET: 's3cret' },
      { waitUntil },
    );
    expect(await res.text()).toBe('%PDF+page');
    expect(waitUntil).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(body).not.toBe(''));
    expect(JSON.parse(body).url).toBe(ORIGINAL);
  });

  it.each([
    { api: async () => new Response(null, { status: 503 }) },
    { api: async () => { throw new Error('down'); } },
  ])('still sends the file when it cannot be recorded, and says so without details', async (how) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { res } = await openFile(how as Parameters<typeof openFile>[0]);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('%PDF+page');
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.join(' ')).not.toMatch(/203\.0|1235\.pdf|s3cret/);
    log.mockRestore();
  });
});

describe('the type a document is sent with', () => {
  async function open(name: string, stored: string | null, { status = 200, extra = '' } = {}) {
    stubFetch(async () => {
      const res = new Response('<script>1</script>', { status });
      res.headers.delete('content-type');
      if (stored) res.headers.set('content-type', stored);
      return res;
    }, `https://s3.jawafdehi.org/x/${name}`);
    return fetchSettled(
      new Request(`https://jawafdehi.org/document-preview?material=laws%2F1${extra}`, { headers: VISITOR }),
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
