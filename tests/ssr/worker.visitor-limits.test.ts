// SPDX-License-Identifier: Hippocratic-3.0
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import worker from '../../worker';
import { waitText } from '../../worker/limit-page';
import { VisitorCounter } from '../../worker/visitor-counter';
import { DAY_MS, isSearchCrawler, readPass, signPass, visitorKey, type Pass } from '../../worker/visitor-limits';
import en from '../../src/i18n/locales/en.json';
import ne from '../../src/i18n/locales/ne.json';
import { documentsLeftOf, refusalOf } from '../../src/utils/document-preview-url';
import { bundle } from '../support/edge-bundle-stub';

// Addresses are from the documentation ranges (RFC 5737, RFC 3849).
const VISITOR = '192.0.2.10';
const PAGE = 'https://jawafdehi.org/case/ram-case/';
const COURT_CASE = 'https://jawafdehi.org/courtcase/special/080-cr-0001';
const SECRET = 'test-secret';
const KEYS = { TURNSTILE_SITE_KEY: 'test-site-key', TURNSTILE_SECRET_KEY: SECRET };
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const NUMBERS = {
  VISITOR_LIMIT_NO_COOKIE: '5/10/30',
  VISITOR_LIMIT_NEW: '20/100/500',
  VISITOR_LIMIT_NEW_ADDRESS: '60/300/1000',
  VISITOR_LIMIT_WITHOUT_CHECK: '5/20/60',
  VISITOR_LIMIT_CHECKED: '40/100/500',
  VISITOR_LIMIT_CHECKED_ADDRESS: '200/1000/3000',
  VISITOR_LIMIT_SIGNED_IN: '60/100/500',
  VISITOR_DOCUMENTS: '5',
  VISITOR_DOCUMENTS_SIGNED_IN: '20',
  VISITOR_DOCUMENTS_ADDRESS: '100',
  VISITOR_READER_PASSES: '100',
  VISITOR_READER_PASSES_UNCHECKED: '20',
};
const START = Date.parse('2026-12-27T00:00:00Z');

/** The real VisitorCounter over an in-memory store, one per address. */
function makeCounters() {
  const objects = new Map<string, { counter: VisitorCounter; store: Map<string, unknown>; alarm?: number }>();
  const get = (name: string) => {
    let entry = objects.get(name);
    if (!entry) {
      const store = new Map<string, unknown>();
      const created = { store } as { counter: VisitorCounter; store: Map<string, unknown>; alarm?: number };
      const kv = { get: (key: string) => store.get(key), put: (key: string, value: unknown) => store.set(key, value) };
      const storage = {
        kv,
        setAlarm: async (time: number) => void (created.alarm = time),
        deleteAll: async () => store.clear(),
      };
      created.counter = new VisitorCounter({ storage }, {});
      objects.set(name, (entry = created));
    }
    return entry;
  };
  return { objects, binding: { idFromName: (name: string) => name, get: (id: unknown) => get(id as string).counter } };
}

function makeEnv(extra: Record<string, unknown> = {}) {
  const counters = makeCounters();
  const env = {
    ASSETS: { fetch: async () => new Response('not found', { status: 404 }) },
    DOCUMENTS: 'open',
    EDGE_SSR_API_SECRET: 'edge',
    VISITOR_LIMITS: 'on',
    ...NUMBERS,
    VISITOR_COUNTER: counters.binding,
    ...extra,
  };
  return { env, counters };
}

function visit(env: unknown, { url = PAGE, ip = VISITOR, cf = {}, headers = {}, method = 'GET' } = {}) {
  const request = new Request(url, { method, headers: { 'CF-Connecting-IP': ip, ...headers } });
  Object.defineProperty(request, 'cf', { value: cf });
  // A cached page: EdgePages answers without rendering anything.
  const ctx = { exports: { EdgePages: { fetch: async () => new Response('cached page', { status: 200 }) } } };
  return worker.fetch(request, env as never, ctx);
}

async function statuses(env: unknown, count: number, options = {}) {
  const seen: number[] = [];
  for (let i = 0; i < count; i += 1) seen.push((await visit(env, options)).status);
  return seen;
}

/** DNS answers by `<type> <name>`; anything else has no record. */
function stubDns(records: Record<string, string>) {
  const fetchMock = vi.fn(async (input: string) => {
    const { searchParams } = new URL(input);
    const data = records[`${searchParams.get('type')} ${searchParams.get('name')}`];
    return Response.json(data ? { Answer: [{ data }] } : {});
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers({ now: START, toFake: ['Date'] });
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const WINDOWS = { VISITOR_LIMIT_NEW_ADDRESS: '20/100/500' };

describe('the three windows', () => {
  it('serves 20 cached pages a minute, refuses the 21st, and recovers', async () => {
    const render = vi.spyOn(bundle, 'render');
    const { env } = makeEnv(WINDOWS);
    expect(await statuses(env, 20)).toEqual(Array(20).fill(200));

    const refused = await visit(env);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBe('60');
    expect(refused.headers.get('Cache-Control')).toBe('no-store');
    expect(refused.headers.get('X-Robots-Tag')).toBe('noindex');
    const html = await refused.text();
    expect(html).toContain('अहिलेको सीमा पुग्यो');
    expect(html).toContain('<b class="time">1 minute</b>');
    expect(html).toContain('<b class="time">१ मिनेट</b>');
    // No keys: waiting is the only way on, so nothing else is offered.
    expect(html).not.toContain('id="check"');
    expect(html).not.toContain('href="/sign-in');
    expect(render).not.toHaveBeenCalled();

    vi.setSystemTime(START + 60_000);
    expect((await visit(env)).status).toBe(200);
  });

  it('refuses the 101st page in an hour and the 501st in a day', async () => {
    const { env } = makeEnv(WINDOWS);
    let now = START;
    const batch = async () => {
      expect(await statuses(env, 20)).toEqual(Array(20).fill(200));
      vi.setSystemTime((now += 60_000));
    };
    for (let hour = 0; hour < 5; hour += 1) {
      for (let i = 0; i < 5; i += 1) await batch();
      expect((await visit(env)).status).toBe(429);
      vi.setSystemTime((now += 3_600_000));
    }
    const refused = await visit(env);
    expect(refused.status).toBe(429);
    // Until the first page is a day old.
    expect(Number(refused.headers.get('Retry-After'))).toBe((START + DAY_MS - now) / 1000);
    vi.setSystemTime(START + DAY_MS);
    expect((await visit(env)).status).toBe(200);
  });

  it('reads the limits from vars and has an off switch', async () => {
    expect(await statuses(makeEnv({ VISITOR_LIMIT_NEW_ADDRESS: '2/200/600' }).env, 3)).toEqual([200, 200, 429]);
    const off = makeEnv({ VISITOR_LIMITS: 'off', VISITOR_LIMIT_NEW_ADDRESS: '1/200/600' });
    expect(await statuses(off.env, 3)).toEqual([200, 200, 200]);
    expect(off.counters.objects.size).toBe(0);
  });

  it('forgets an address a day after its last page', async () => {
    const { env, counters } = makeEnv();
    await visit(env);
    const entry = counters.objects.get(VISITOR)!;
    vi.setSystemTime(START + 1000);
    await visit(env);
    vi.setSystemTime(entry.alarm!);
    await entry.counter.alarm();
    expect(entry.store.size).toBe(1);
    vi.setSystemTime(entry.alarm!);
    await entry.counter.alarm();
    expect(entry.store.size).toBe(0);
  });
});

describe('what counts', () => {
  it('does not count redirects, the homepage (our uptime check) or listings', async () => {
    const { env, counters } = makeEnv();
    for (const path of ['/case/ram-case', '/', '/search/?type=case&page=2', '/browse/']) {
      await visit(env, { url: `https://jawafdehi.org${path}` });
    }
    expect(counters.objects.size).toBe(0);
  });

  it('groups IPv6 by /64 and keeps IPv4 addresses apart', async () => {
    expect(visitorKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(visitorKey('2001:0DB8:1:2::9')).toBe('2001:db8:1:2::/64');
    expect(visitorKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(visitorKey('192.0.2.11')).toBe('192.0.2.11');
    for (const bad of [null, '', 'unknown', '2001:db8:1']) expect(visitorKey(bad)).toBeNull();

    const { env } = makeEnv({ VISITOR_LIMIT_NEW_ADDRESS: '1/200/600' });
    expect((await visit(env, { ip: '2001:db8:1:2::1' })).status).toBe(200);
    expect((await visit(env, { ip: '2001:db8:1:2:ffff::2' })).status).toBe(429);
    expect((await visit(env, { ip: '2001:db8:1:3::1' })).status).toBe(200);
  });
});

describe('search engines and link previews', () => {
  const FACEBOOK = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';
  const STRICT = { ...KEYS, VISITOR_LIMIT_NO_COOKIE: '1/9/9', VISITOR_CHECK_FIRST: 'courtcase' };
  it.each([
    ['a search engine Cloudflare verified', 'DuckDuckBot/1.1', { verifiedBotCategory: 'Search Engine Crawler' }],
    ["Facebook's link preview from Meta's network", FACEBOOK, { asn: 32934 }],
  ])('never stops %s', async (_, name, cf) => {
    const { env } = makeEnv(STRICT);
    const headers = { 'User-Agent': name };
    expect(await statuses(env, 3, { cf, headers })).toEqual([200, 200, 200]);
    expect((await visit(env, { cf, headers, url: COURT_CASE })).status).toBe(200);
  });

  it.each([
    ["Meta's AI search crawler", 'meta-webindexer/1.1', { asn: 32934, verifiedBotCategory: 'Page Preview' }],
    ['an AI search crawler', 'OAI-SearchBot/1.3', { verifiedBotCategory: 'AI Search' }],
    ['an AI assistant', 'Claude-User', { verifiedBotCategory: 'AI Assistant' }],
    ['a copied name', FACEBOOK, { asn: 64496 }],
  ])('stops %s like anyone else', async (_, name, cf) => {
    const { env } = makeEnv(STRICT);
    const headers = { 'User-Agent': name };
    expect(await statuses(env, 2, { cf, headers })).toEqual([200, 429]);
    expect((await visit(env, { cf, headers, url: COURT_CASE })).status).toBe(403);
  });

  it('lets a real Googlebot past the limit, and not a fake one', async () => {
    stubDns({
      'PTR 10.2.0.192.in-addr.arpa': 'crawl-192-0-2-10.googlebot.com.',
      'A crawl-192-0-2-10.googlebot.com': VISITOR,
      // This one's owner can write any PTR, but Google's name does not point back.
      'PTR 11.2.0.192.in-addr.arpa': 'crawl-192-0-2-11.googlebot.com.',
      'PTR 12.2.0.192.in-addr.arpa': '12.2.0.192.bc.googleusercontent.com.',
    });
    const { env } = makeEnv({ VISITOR_LIMIT_NEW_ADDRESS: '1/200/600' });
    const headers = { 'User-Agent': GOOGLEBOT };
    // Google's cloud shares Google's network number, so that is no exemption.
    const cf = { asn: 15169 };
    expect(await statuses(env, 3, { headers, cf })).toEqual([200, 200, 200]);
    expect(await statuses(env, 2, { headers, cf, ip: '192.0.2.11' })).toEqual([200, 429]);
    expect(await statuses(env, 2, { headers, cf, ip: '192.0.2.12' })).toEqual([200, 429]);
  });

  it('checks an IPv6 crawler, and looks nothing up for a browser', async () => {
    const reversed = '1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2.ip6.arpa';
    const dns = stubDns({
      [`PTR ${reversed}`]: 'crawl-v6.googlebot.com.',
      'AAAA crawl-v6.googlebot.com': '2001:db8:0:0::1',
    });
    expect(await isSearchCrawler(GOOGLEBOT, '2001:db8::1')).toBe(true);
    // A lookup the caller can stall must not let them through.
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('timed out')));
    expect(await isSearchCrawler(GOOGLEBOT, '2001:db8::1')).toBeNull();
    // DNS over HTTPS reports a failed lookup (2, SERVFAIL) as HTTP 200; 3 means no such name.
    vi.stubGlobal('fetch', async () => Response.json({ Status: 2 }));
    expect(await isSearchCrawler(GOOGLEBOT, '2001:db8::1')).toBeNull();
    vi.stubGlobal('fetch', async () => Response.json({ Status: 3 }));
    expect(await isSearchCrawler(GOOGLEBOT, '2001:db8::1')).toBe(false);
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('timed out')));
    // It is told to come back, not given the check page with its noindex.
    const { env } = makeEnv({ ...KEYS, VISITOR_LIMIT_NO_COOKIE: '1/9/9', VISITOR_CHECK_FIRST: 'courtcase' });
    const headers = { 'User-Agent': GOOGLEBOT };
    expect((await visit(env, { headers })).status).toBe(200);
    for (const url of [PAGE, COURT_CASE]) {
      const res = await visit(env, { headers, url });
      expect([res.status, res.headers.get('Retry-After'), res.headers.get('X-Robots-Tag')]).toEqual([503, '600', null]);
    }
    vi.stubGlobal('fetch', dns);
    dns.mockClear();
    expect(await isSearchCrawler('Mozilla/5.0 Chrome/140.0', VISITOR)).toBe(false);
    expect(dns).not.toHaveBeenCalled();
  });
});

const LIMITS = { ...KEYS, VISITOR_LIMIT_NEW: '1/2/3', VISITOR_LIMIT_CHECKED: '2/4/6', VISITOR_LIMIT_SIGNED_IN: '5/9/9' };
const send = (env: unknown, path: string, init: RequestInit = {}) =>
  worker.fetch(
    new Request(`https://jawafdehi.org${path}`, {
      ...init,
      headers: { 'CF-Connecting-IP': VISITOR, ...(init.headers as Record<string, string>) },
    }),
    env as never,
  );
const post = (env: unknown, fields: Record<string, string>, cookie = '') =>
  send(env, '/human-check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
    body: new URLSearchParams(fields).toString(),
  });
const cookieOf = (res: Response) => res.headers.getSetCookie()[0].split(';')[0];
const solve = (env: unknown, next = '/case/ram-case/', cookie = '') =>
  post(env, { 'cf-turnstile-response': 'token', next }, cookie);
const accept = () => {
  const siteverify = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ success: true }));
  vi.stubGlobal('fetch', siteverify);
  return siteverify;
};
const memberCookie = (id = 'c') => signPass(SECRET, { level: 'member', id: id.repeat(32), account: `person-${id}` }, START);

describe('counting by browser', () => {
  it('gives a first visit a cookie, once, and counts by it', async () => {
    const { env } = makeEnv(LIMITS);
    const first = await visit(env);
    expect(first.status).toBe(200);
    expect(await first.text()).toBe('cached page');
    expect(first.headers.getSetCookie()).toHaveLength(1);
    expect(first.headers.getSetCookie()[0]).toMatch(/; Max-Age=604800; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
    const headers = { Cookie: cookieOf(first) };
    const second = await visit(env, { headers });
    expect(second.status).toBe(200);
    expect(second.headers.getSetCookie()).toEqual([]);
    expect((await visit(env, { headers })).status).toBe(429);
    // Someone else behind the same mobile address, and the same phone on another address.
    expect((await visit(env, { headers: { Cookie: cookieOf(await visit(env)) } })).status).toBe(200);
    expect((await visit(env, { headers, ip: '192.0.2.99' })).status).toBe(429);
  });

  it('leads a visitor that never keeps the cookie to the check after a few pages', async () => {
    const { env, counters } = makeEnv(KEYS);
    expect(await statuses(env, 6)).toEqual([200, 200, 200, 200, 200, 429]);
    const refused = await visit(env);
    expect(refused.headers.getSetCookie()).toEqual([]);
    expect(await refused.text()).toContain('id="check"');
    // One counter for the address, not one for each request.
    expect(counters.objects.size).toBe(1);
  });

  it('gives a collection of fresh cookies no more than the address ceiling', async () => {
    const { env } = makeEnv({ ...KEYS, VISITOR_LIMIT_NEW_ADDRESS: '2/9/9' });
    const seen: number[] = [];
    for (const id of ['a', 'b', 'd']) {
      const cookie = await signPass(SECRET, { level: 'new', id: id.repeat(32) }, START);
      seen.push((await visit(env, { headers: { Cookie: cookie } })).status);
    }
    expect(seen).toEqual([200, 200, 429]);
  });

  it('charges a refused page to nobody', async () => {
    const { env, counters } = makeEnv({ ...KEYS, VISITOR_LIMIT_NEW_ADDRESS: '1/9/9', VISITOR_LIMIT_NEW: '2/9/9' });
    const cookie = async (id: string) => ({ Cookie: await signPass(SECRET, { level: 'new', id: id.repeat(32) }, START) });
    const [one, two] = [await cookie('a'), await cookie('b')];
    expect((await visit(env, { headers: one })).status).toBe(200);
    // The address is full: these refusals must not use up the second browser.
    expect(await statuses(env, 4, { headers: two })).toEqual([429, 429, 429, 429]);
    expect(counters.objects.get(`browser:${'b'.repeat(32)}`)!.store.size).toBe(0);
    vi.setSystemTime(START + 60_000);
    expect((await visit(env, { headers: two })).status).toBe(200);
    // And a browser over its own limit does not use up the address.
    const full = makeEnv({ ...KEYS, VISITOR_LIMIT_NEW_ADDRESS: '3/9/9', VISITOR_LIMIT_NEW: '1/9/9' });
    expect(await statuses(full.env, 5, { headers: one })).toEqual([200, 429, 429, 429, 429]);
    expect((await visit(full.env, { headers: two })).status).toBe(200);
  });

  it('can ask listed networks for the check before any page', async () => {
    const { env } = makeEnv({ ...KEYS, VISITOR_CHECK_NETWORKS: '64496, 64497' });
    expect((await visit(env, { cf: { asn: 64497 } })).status).toBe(403);
    expect((await visit(env, { cf: { asn: 64498 } })).status).toBe(200);
    accept();
    const headers = { Cookie: cookieOf(await solve(env)) };
    expect((await visit(env, { cf: { asn: 64497 }, headers })).status).toBe(200);
  });
});

/** The API opens every record; the file host answers `file`. */
function stubFiles(file: () => Response) {
  const stub = vi.fn(async (url: string) => {
    if (url.endsWith('/internal/open-file/')) return Response.json({ url: 'https://s3.jawafdehi.org/1.pdf', etag: 'tag-1', first_page: btoa('+page') });
    if (url.endsWith('/internal/document-opened/')) return new Response(null, { status: 204 });
    const res = file();
    res.headers.set('ETag', '"tag-1"');
    return res;
  });
  vi.stubGlobal('fetch', stub);
  return stub;
}

describe('original files', () => {
  const doc = (name: string) =>
    `https://jawafdehi.org/document-preview?material=${encodeURIComponent(`laws/${name}`)}`;
  beforeEach(() => void stubFiles(() => new Response('%PDF')));

  it('opens 5 different files a day without sign-in; the same file again is free', async () => {
    const { env, counters } = makeEnv(KEYS);
    const headers = { Cookie: cookieOf(await visit(env, { url: doc('1.pdf') })) };
    const open = async (name: string, method = 'GET') => (await visit(env, { url: doc(name), headers, method })).status;
    expect(await open('1.pdf', 'HEAD')).toBe(200);
    for (const name of ['2.md', '3.pdf', '4.pdf', '5.pdf', '5.pdf']) expect(await open(name)).toBe(200);
    const refused = await visit(env, { url: doc('6.pdf'), headers });
    expect(refused.status).toBe(429);
    expect(refused.headers.get('X-Visitor-Limit')).toBe('documents');
    expect(refused.headers.get('X-Visitor-Limit-Documents')).toBe('5');
    const html = await refused.text();
    expect(html).toContain("You've opened today's 5 documents");
    expect(html).toContain('आजका ५ कागजात');
    expect(html).toContain('/sign-in?next=%2Fdocument-preview');
    // Files used up do not close the pages, and the first file still opens.
    expect((await visit(env, { headers })).status).toBe(200);
    expect(await open('1.pdf')).toBe(200);
    // The counter holds no file name.
    expect(JSON.stringify([...counters.objects.values()].map(({ store }) => [...store]))).not.toContain('pdf');

    // START is 05:45 in Nepal: midnight there is 18:15 UTC.
    expect(Number(refused.headers.get('Retry-After'))).toBe(18.25 * 3600);
    vi.setSystemTime(START + 18.25 * 3_600_000);
    expect(await open('6.pdf')).toBe(200);
  });

  it('leads a visitor that drops the cookie to the check after 5 files, not to a stop', async () => {
    const { env } = makeEnv({ ...KEYS, VISITOR_LIMIT_NO_COOKIE: '50/50/50' });
    stubFiles(() => new Response('down', { status: 502 }));
    await visit(env, { url: doc('broken.pdf') });
    stubFiles(() => new Response('%PDF'));
    for (const n of [1, 2, 3, 4, 5]) expect((await visit(env, { url: doc(`${n}.pdf`) })).status).toBe(200);
    const refused = await visit(env, { url: doc('6.pdf') });
    expect(refused.status).toBe(429);
    expect(refused.headers.get('X-Visitor-Limit')).toBe('pages');
    expect(await refused.text()).toContain('id="check"');
    // A neighbour on the same address passes the check and has their own five.
    accept();
    const headers = { Cookie: cookieOf(await solve(env)) };
    stubFiles(() => new Response('%PDF'));
    expect((await visit(env, { url: doc('6.pdf'), headers })).status).toBe(200);
  });

  it('gives a renewed pass without the check no new files', async () => {
    const { env } = makeEnv({ ...KEYS, VISITOR_LIMIT_WITHOUT_CHECK: '50/50/50' });
    const seen: number[] = [];
    for (const n of [1, 2, 3, 4, 5, 6]) {
      const headers = { Cookie: cookieOf(await post(env, { next: '/', 'without-check': '1' })) };
      seen.push((await visit(env, { url: doc(`${n}.pdf`), headers })).status);
    }
    expect(seen).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it('stays closed when the limits are switched off, while pages open', async () => {
    for (const value of ['off', undefined]) {
      const { env } = makeEnv({ ...KEYS, VISITOR_LIMITS: value });
      const closed = await visit(env, { url: doc('1.pdf') });
      expect([closed.status, closed.headers.get('X-Visitor-Limit')]).toEqual([403, null]);
      expect((await visit(env)).status).toBe(200);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('stays closed without the keys, and when the counter is broken', async () => {
    const closed = await visit(makeEnv().env, { url: doc('1.pdf') });
    // Without the header the viewer says that documents are closed.
    expect([closed.status, closed.headers.get('X-Visitor-Limit')]).toEqual([403, null]);
    const broken = { ...KEYS, VISITOR_COUNTER: undefined };
    expect((await visit(makeEnv(broken).env, { url: doc('1.pdf') })).status).toBe(503);
    expect((await visit(makeEnv({ ...KEYS, VISITOR_DOCUMENTS_ADDRESS: 'x' }).env, { url: doc('1.pdf') })).status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('asks for sign-in after the documents of a whole address, and leaves accounts alone', async () => {
    const { env } = makeEnv({ ...KEYS, VISITOR_DOCUMENTS_ADDRESS: '2' });
    const open = async (id: string, name: string, level: Pass['level'] = 'checked') =>
      visit(env, { url: doc(name), headers: { Cookie: await signPass(SECRET, { level, id: id.repeat(32), account: 'person-1' }, START) } });
    // A file that could not be sent is given back to the address too.
    stubFiles(() => new Response('gone', { status: 404 }));
    await open('a', '0.pdf');
    stubFiles(() => new Response('%PDF'));
    expect([(await open('a', '1.pdf')).status, (await open('b', '2.pdf')).status]).toEqual([200, 200]);
    const refused = await open('d', '3.pdf');
    expect([refused.status, refused.headers.get('X-Visitor-Limit')]).toEqual([429, 'address']);
    const html = await refused.text();
    expect(html).toContain('Daily document limit reached. Sign in to open more.');
    expect(html).toContain('आजको कागजात सीमा पुग्यो। थप हेर्न साइन इन गर्नुहोस्।');
    // The count is the connection's, and the line below does not repeat the title.
    expect(html).toContain('This limit is shared by everyone on your internet connection.');
    expect(html).toContain('यो सीमा तपाईंको इन्टरनेट जडान चलाउने सबैका लागि साझा हो।');
    expect(html).not.toContain('Google');
    expect(html).toContain('href="/sign-in?next=');
    expect((await open('a', '1.pdf')).status).toBe(200);
    expect((await open('e', '3.pdf', 'member')).status).toBe(200);

    const off = makeEnv({ ...KEYS, VISITOR_DOCUMENTS_ADDRESS: '0' }).env;
    for (const id of ['a', 'b', 'd']) {
      const headers = { Cookie: await signPass(SECRET, { level: 'checked', id: id.repeat(32) }, START) };
      expect((await visit(off, { url: doc(`${id}.pdf`), headers })).status).toBe(200);
    }
  });

  it('says how many are left, and reading that uses none up', async () => {
    const { env } = makeEnv(KEYS);
    const numbers = ({ headers }: Response) =>
      ['Left', 'Limit', 'Signed-In'].map((name) => headers.get(`X-Documents-${name}`));
    const left = async (headers = {}) => {
      const res = await visit(env, { url: 'https://jawafdehi.org/documents-left', headers });
      expect([res.status, res.headers.get('Cache-Control')]).toEqual([200, 'no-store']);
      return numbers(res);
    };
    expect(await left()).toEqual(['5', '5', null]);
    const first = await visit(env, { url: doc('1.pdf') });
    expect(numbers(first)).toEqual(['4', '5', null]);
    expect(first.headers.get('Cache-Control')).toBe('private, no-store');
    const headers = { Cookie: cookieOf(first) };
    expect([await left(headers), await left(headers)]).toEqual([['4', '5', null], ['4', '5', null]]);
    expect(numbers(await visit(env, { url: doc('1.pdf'), headers }))).toEqual(['4', '5', null]);
    for (const n of [2, 3, 4]) await visit(env, { url: doc(`${n}.pdf`), headers });
    expect(numbers(await visit(env, { url: doc('5.pdf'), headers }))).toEqual(['0', '5', null]);

    const member = { Cookie: await memberCookie() };
    expect(numbers(await visit(env, { url: doc('1.pdf'), headers: member }))).toEqual(['19', '20', '1']);
    expect(await left(member)).toEqual(['19', '20', '1']);
    // Nothing is counted: no numbers.
    expect(numbers(await visit(makeEnv().env, { url: 'https://jawafdehi.org/documents-left' }))).toEqual([null, null, null]);
  });

  it('counts material pages as pages, not as documents', async () => {
    const { env } = makeEnv({ ...KEYS, VISITOR_DOCUMENTS: '2', VISITOR_DOCUMENTS_SIGNED_IN: '1' });
    const material = (n: number) => `https://jawafdehi.org/material/ciaa/report/${n}`;
    const headers = { Cookie: await signPass(SECRET, { level: 'checked', id: 'a'.repeat(32) }, START) };
    expect((await visit(env, { url: material(1), headers })).status).toBe(200);
    expect((await visit(env, { url: `${material(1)}?tab=text`, headers })).status).toBe(200);
    expect((await visit(env, { url: doc('1.pdf'), headers })).status).toBe(200);
    expect((await visit(env, { url: doc('2.pdf'), headers })).status).toBe(200);
    expect((await visit(env, { url: doc('3.pdf'), headers })).status).toBe(429);
    expect((await visit(env, { url: material(2), headers })).status).toBe(200);
    // Pages of other types stay open.
    expect((await visit(env, { headers })).status).toBe(200);
    for (const n of [1, 2, 3]) {
      expect((await visit(env, { url: material(n), headers: { Cookie: await memberCookie() } })).status).toBe(200);
    }
  });

  it('sends no file for a method it does not count', async () => {
    const { env } = makeEnv(KEYS);
    for (const method of ['POST', 'PUT', 'OPTIONS']) {
      expect((await visit(env, { url: doc('1.pdf'), method })).status).toBe(405);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('tells the viewer about a check before the first file', async () => {
    const { env } = makeEnv({ ...KEYS, VISITOR_CHECK_FIRST: 'document' });
    const res = await visit(env, { url: doc('1.pdf') });
    expect([res.status, res.headers.get('X-Visitor-Limit')]).toEqual([403, 'pages']);
  });

  it('takes nothing for a file that could not be sent', async () => {
    const { env } = makeEnv({ ...KEYS, VISITOR_DOCUMENTS: '1' });
    const headers = { Cookie: await signPass(SECRET, { level: 'new', id: 'a'.repeat(32) }, START) };
    const get = async (url: string) => (await visit(env, { url, headers })).status;
    stubFiles(() => new Response('gone', { status: 404 }));
    expect(await get(doc('missing.pdf'))).toBe(404);
    // Nor for one the API refuses.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    expect(await get(doc('refused.pdf'))).toBe(403);
    expect(await get('https://jawafdehi.org/document-preview?url=https%3A%2F%2Fevil.example%2Fa.pdf')).toBe(403);
    stubFiles(() => new Response('%PDF'));
    expect([await get(doc('1.pdf')), await get(doc('2.pdf'))]).toEqual([200, 429]);
    // A later failure does not uncount a file already read.
    stubFiles(() => new Response('down', { status: 502 }));
    await get(doc('1.pdf'));
    expect(await get(doc('2.pdf'))).toBe(429);
  });

  it('does not mark a file as opened when a page limit refuses it', async () => {
    const { env } = makeEnv({ ...KEYS, VISITOR_LIMIT_NEW: '1/9/9' });
    const headers = { Cookie: await signPass(SECRET, { level: 'new', id: 'a'.repeat(32) }, START) };
    const get = async (name: string) => (await visit(env, { url: doc(name), headers })).status;
    expect([await get('1.pdf'), await get('2.pdf'), await get('2.pdf')]).toEqual([200, 429, 429]);
  });

  it('tells a signed-in reader when the next documents open', async () => {
    const { env } = makeEnv({ ...KEYS, VISITOR_DOCUMENTS_SIGNED_IN: '1' });
    const headers = { Cookie: await memberCookie() };
    for (const name of ['1.pdf', '1.pdf']) expect((await visit(env, { url: doc(name), headers })).status).toBe(200);
    const refused = await visit(env, { url: doc('2.pdf'), headers });
    expect(refused.headers.get('X-Visitor-Limit')).toBe('signed-in');
    const html = await refused.text();
    expect(html).toContain('<b class="time">19 hours</b>');
    expect(html).not.toContain('href="/sign-in');
  });

  it('is understood by the document viewer', async () => {
    const { env } = makeEnv({ ...KEYS, VISITOR_DOCUMENTS: '1', VISITOR_DOCUMENTS_SIGNED_IN: '1', VISITOR_DOCUMENTS_ADDRESS: '2' });
    const open = async (id: string, name: string) =>
      visit(env, { url: doc(name), headers: { Cookie: await signPass(SECRET, { level: 'checked', id: id.repeat(32) }, START) } });
    expect(documentsLeftOf(await open('a', '1.pdf'))).toEqual({ left: 0, limit: 1, signedIn: false });
    expect(refusalOf(await open('a', '2.pdf'))).toEqual({ why: 'documents', limit: 1 });
    await open('b', '2.pdf');
    const address = await open('d', '3.pdf');
    expect(refusalOf(address)).toEqual({ why: 'address' });
    // The viewer and the full page say the same.
    const html = await address.text();
    for (const { documentPreview } of [en, ne]) {
      expect(html).toContain(documentPreview.addressTitle);
      expect(html).toContain(documentPreview.address);
    }

    const member = { Cookie: await memberCookie() };
    expect(documentsLeftOf(await visit(env, { url: doc('1.pdf'), headers: member }))).toEqual({ left: 0, limit: 1, signedIn: true });
    expect(refusalOf(await visit(env, { url: doc('2.pdf'), headers: member }))).toEqual({ why: 'signed-in', retryAfter: 18.25 * 3600 });

    const first = makeEnv({ ...KEYS, VISITOR_CHECK_FIRST: 'document' }).env;
    expect(refusalOf(await visit(first, { url: doc('1.pdf') }))).toEqual({ why: 'pages' });
    expect(refusalOf(await visit(makeEnv().env, { url: doc('1.pdf') }))).toEqual({ why: 'closed' });
  });

  it('exempts nobody', async () => {
    const { env } = makeEnv({ ...KEYS, VISITOR_DOCUMENTS: '1' });
    const headers = {
      'User-Agent': 'facebookexternalhit/1.1',
      Cookie: await signPass(SECRET, { level: 'new', id: 'a'.repeat(32) }, START),
    };
    const get = (name: string) => visit(env, { url: doc(name), headers, cf: { asn: 32934 } });
    expect([(await get('1.pdf')).status, (await get('2.pdf')).status]).toEqual([200, 429]);
  });
});

describe('the human check', () => {
  it('raises the limits of one browser, and solving it again gives no new count', async () => {
    const siteverify = accept();
    const { env } = makeEnv(LIMITS);
    const browser = cookieOf(await visit(env));
    await visit(env, { headers: { Cookie: browser } });
    const refused = await visit(env, { headers: { Cookie: browser } });
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Content-Security-Policy')).toContain('frame-src https://challenges.cloudflare.com');
    const html = await refused.text();
    expect(html).toContain('data-key="test-site-key"');
    expect(html).toContain('data-next="/case/ram-case/"');

    const solved = await solve(env, '/case/ram-case/', browser);
    expect(solved.status).toBe(303);
    expect(solved.headers.get('Location')).toBe('/case/ram-case/');
    expect(Object.fromEntries(siteverify.mock.calls[0][1].body as URLSearchParams)).toEqual({
      secret: SECRET,
      response: 'token',
      remoteip: VISITOR,
    });
    expect(solved.headers.getSetCookie()[0]).toContain('; Max-Age=86400; Path=/; Secure; HttpOnly; SameSite=Lax');
    // One page of the two a minute was used before the check.
    const headers = { Cookie: cookieOf(solved) };
    expect(await statuses(env, 2, { headers })).toEqual([200, 429]);
    const again = { Cookie: cookieOf(await solve(env, '/', cookieOf(solved))) };
    expect((await visit(env, { headers: again })).status).toBe(429);
    // Another check would not help here; signing in would.
    const over = await (await visit(env, { headers })).text();
    expect(over).not.toContain('id="check"');
    expect(over).toContain('href="/sign-in');
  });

  it('offers the check only where it helps, and sign-in where it does not', async () => {
    // As in wrangler.toml: the check raises the minute, not the hour.
    const { env } = makeEnv({ ...KEYS, VISITOR_LIMIT_NEW: '1/2/9', VISITOR_LIMIT_CHECKED: '2/2/9' });
    const headers = { Cookie: cookieOf(await visit(env)) };
    const screen = async () => (await visit(env, { headers })).text();
    expect((await visit(env, { headers })).status).toBe(200);
    expect(await screen()).toContain('id="check"');
    vi.setSystemTime(START + 60_000);
    expect((await visit(env, { headers })).status).toBe(200);
    vi.setSystemTime(START + 120_000);
    const hour = await screen();
    expect(hour).not.toContain('id="check"');
    expect(hour).toContain('href="/sign-in');
    // An account has a count of its own, so that does open the page.
    expect((await visit(env, { headers: { Cookie: await memberCookie() } })).status).toBe(200);
  });

  it('caps an address that keeps solving checks with new cookies', async () => {
    accept();
    const { env } = makeEnv({ ...LIMITS, VISITOR_LIMIT_CHECKED_ADDRESS: '3/9/9' });
    const seen: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      seen.push((await visit(env, { headers: { Cookie: cookieOf(await solve(env)) } })).status);
    }
    expect(seen).toEqual([200, 200, 200, 429]);
  });

  it('does not take a sign-in away', async () => {
    accept();
    const res = await solve(makeEnv(LIMITS).env, '/case/ram-case/', await memberCookie());
    expect(res.headers.get('Location')).toBe('/case/ram-case/');
    expect(res.headers.get('Set-Cookie')).toBeNull();
  });

  it('gives no pass when Cloudflare rejects the token or cannot be reached', async () => {
    const { env } = makeEnv(KEYS);
    for (const siteverify of [
      async () => Response.json({ success: false }),
      async () => Promise.reject(new Error('down')),
    ]) {
      vi.stubGlobal('fetch', vi.fn(siteverify));
      const res = await solve(env, '/case/ram-case/?a="><script>alert(1)</script>');
      expect(res.headers.get('Set-Cookie')).toBeNull();
      expect(res.status).toBe(303);
      const page = await send(env, res.headers.get('Location')!);
      expect(page.status).toBe(200);
      const html = await page.text();
      expect(html).toContain('role="alert"');
      expect(html).toContain('/case/ram-case/');
      expect(html).not.toContain('<script>alert');
    }
  });

  it('lets a browser the check cannot load in read a few pages, counted per address', async () => {
    const { env } = makeEnv(LIMITS);
    const few = async () => ({ Cookie: cookieOf(await post(env, { next: '/', 'without-check': '1' })) });
    const headers = await few();
    expect(await statuses(env, 6, { headers })).toEqual([200, 200, 200, 200, 200, 429]);
    // Asking again gives nothing more.
    expect((await visit(env, { headers: await few() })).status).toBe(429);
  });

  it('never redirects off the site, and is off without a secret', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ success: true })));
    const { env } = makeEnv(KEYS);
    for (const next of ['https://evil.example/', '//evil.example/', 'javascript:alert(1)']) {
      expect((await solve(env, next)).headers.get('Location')).toBe('/');
    }
    expect((await solve(env, 'https://jawafdehi.org//evil.example/')).headers.get('Location')).toBe('/evil.example/');
    expect((await solve(makeEnv().env)).status).toBe(404);
  });

  it('refuses an expired, forged or upgraded pass', async () => {
    const pass: Pass = { level: 'checked', id: 'a'.repeat(32) };
    const cookie = await signPass(SECRET, pass, START);
    expect(await readPass(SECRET, cookie, START)).toEqual(pass);
    expect(await readPass(SECRET, cookie, START + DAY_MS)).toBeNull();
    expect(await readPass('other-secret', cookie, START)).toBeNull();
    expect(await readPass(SECRET, cookie.replace('checked', 'member'), START)).toBeNull();
    expect(await readPass(SECRET, cookie.replace(/[0-9a-f]{64}$/, '0'.repeat(64)), START)).toBeNull();
    expect(await readPass(SECRET, null, START)).toBeNull();
  });

  describe('the account in a member pass', () => {
    const member: Pass = { level: 'member', id: 'a'.repeat(32), account: '312345678901234567' };
    /** Signed with our own key, whatever it says. */
    const signed = (body: string) =>
      `__Host-visitor-pass=${body}.${createHmac('sha256', SECRET).update(`visitor-pass:v1:${body}`).digest('hex')}`;
    const partsOf = (cookie: string) => cookie.split('=')[1].split('.');

    it('is read back for one day, and cannot be read from the cookie', async () => {
      const cookie = await signPass(SECRET, member, START);
      expect(await readPass(SECRET, cookie, START + DAY_MS - 1000)).toEqual(member);
      expect(await readPass(SECRET, cookie, START + DAY_MS)).toBeNull();
      const sealed = partsOf(cookie)[3];
      for (const text of [cookie, Buffer.from(sealed, 'hex').toString('latin1')]) expect(text).not.toContain(member.account);
      // The same account looks different in every pass.
      expect(partsOf(await signPass(SECRET, member, START))[3]).not.toBe(sealed);
      await expect(signPass(SECRET, { level: 'member', id: member.id }, START)).rejects.toThrow('account');
    });

    it('makes the pass worthless when it is missing, damaged or from another pass', async () => {
      const [level, id, expires, sealed] = partsOf(await signPass(SECRET, member, START));
      const body = `${level}.${id}.${expires}`;
      expect(await readPass(SECRET, signed(`${body}.${sealed}`), START)).toEqual(member);
      const bad = {
        'from before the account was in it': body,
        damaged: `${body}.${sealed.slice(0, -1)}${sealed.endsWith('0') ? '1' : '0'}`,
        'cut short': `${body}.${sealed.slice(0, 60)}`,
        'another id': `member.${'b'.repeat(32)}.${expires}.${sealed}`,
        'a later end': `member.${id}.${Number(expires) + 60}.${sealed}`,
        'on another level': `checked.${id}.${expires}.${sealed}`,
      };
      for (const [what, text] of Object.entries(bad)) {
        expect([what, await readPass(SECRET, signed(text), START)]).toEqual([what, null]);
      }
    });

    it('leaves a reader with an old member pass on the footing of a first visit', async () => {
      const { env } = makeEnv({ ...LIMITS, VISITOR_CHECK_FIRST: 'courtcase' });
      const headers = { Cookie: signed(`member.${member.id}.${START / 1000 + 6 * 86_400}`) };
      const page = await visit(env, { headers });
      expect(page.status).toBe(200);
      expect(cookieOf(page)).toMatch(/^__Host-visitor-pass=new\./);
      expect((await visit(env, { url: COURT_CASE, headers })).status).toBe(403);
      expect((await visit(env, { url: COURT_CASE, headers: { Cookie: await signPass(SECRET, member, START) } })).status).toBe(200);
    });
  });
});

describe('the check before the first page', () => {
  const FIRST = { ...KEYS, VISITOR_CHECK_FIRST: 'courtcase, entity' };
  const passed = async (env: unknown) => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ success: true })));
    return { Cookie: cookieOf(await solve(env)) };
  };

  it('asks at once on the listed page types, and leaves cases open', async () => {
    const { env } = makeEnv(FIRST);
    const res = await visit(env, { url: COURT_CASE });
    expect(res.status).toBe(403);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const html = await res.text();
    expect(html).toContain('id="check"');
    expect(html).toContain('href="/sign-in');
    expect(html).toContain('data-next="/courtcase/special/080-cr-0001"');
    expect((await visit(env)).status).toBe(200);
    expect((await visit(env, { url: COURT_CASE, headers: await passed(env) })).status).toBe(200);
  });

  it('offers no way round: neither the small allowance nor another spelling', async () => {
    const { env } = makeEnv(FIRST);
    expect(await (await visit(env, { url: COURT_CASE })).text()).not.toContain('without-check');
    const again = await send(env, '/human-check?notice=check&next=%2Fcourtcase%2Fspecial%2F080-cr-0001');
    expect(await again.text()).not.toContain('without-check');
    const few = { Cookie: cookieOf(await post(env, { next: '/', 'without-check': '1' })) };
    expect((await visit(env, { url: COURT_CASE, headers: few })).status).toBe(403);
    for (const path of ['/CourtCase/special/080-cr-0001', '/courtcase/special/080-cr-0001/', '/%63ourtcase/special/080-cr-0001']) {
      expect([path, (await visit(env, { url: `https://jawafdehi.org${path}` })).status]).not.toEqual([path, 200]);
    }
  });

  it('holds when the counter is broken, while cases stay open', async () => {
    const { env } = makeEnv({ ...FIRST, VISITOR_COUNTER: undefined });
    expect((await visit(env, { url: COURT_CASE })).status).toBe(403);
    expect((await visit(env)).status).toBe(200);
    expect((await visit(env, { url: COURT_CASE, headers: await passed(env) })).status).toBe(200);
  });

  it('is off without both keys, when nobody could pass it', async () => {
    const { env } = makeEnv({ ...FIRST, TURNSTILE_SITE_KEY: '' });
    expect((await visit(env, { url: COURT_CASE })).status).toBe(200);
  });

  it('caps court cases by themselves, for each browser', async () => {
    const { env } = makeEnv({ ...FIRST, VISITOR_HOURLY_CAPS: 'courtcase=2' });
    const headers = await passed(env);
    expect(await statuses(env, 3, { url: COURT_CASE, headers })).toEqual([200, 200, 429]);
    const html = await (await visit(env, { url: COURT_CASE, headers })).text();
    expect(html).toContain('<b class="time">1 hour</b>');
    // The check would not open another. Signing in would, but the page does not offer it.
    expect(html).not.toContain('id="check"');
    expect(html).not.toContain('href="/sign-in');
    expect((await visit(env, { headers })).status).toBe(200);
    vi.setSystemTime(START + 3_600_000);
    expect((await visit(env, { url: COURT_CASE, headers })).status).toBe(200);
  });
});

describe('the check before the first document', () => {
  const setting = /^VISITOR_CHECK_FIRST = "(.+)"$/m.exec(readFileSync(join(__dirname, '../../wrangler.toml'), 'utf8'))![1];
  const LIVE = { ...KEYS, VISITOR_CHECK_FIRST: setting };
  const FILE = 'https://s3.jawafdehi.org/1.pdf';
  const DOCUMENT = 'https://jawafdehi.org/document-preview?material=laws%2F1';
  const VIEWER = `/document-viewer?${new URLSearchParams({ title: 'A', type: 'pdf', material: 'laws/1' })}`;
  const pass = async (level: 'new' | 'few' | 'checked') => ({ Cookie: await signPass(SECRET, { level, id: 'a'.repeat(32) }, START) });
  let storage: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    storage = vi.fn(async (url: string) =>
      url.includes('siteverify')
        ? Response.json({ success: true })
        : url.endsWith('/internal/open-file/')
          ? Response.json({ url: FILE, etag: 'tag-1', first_page: btoa('+page') })
          : new Response('%PDF', { headers: { ETag: '"tag-1"' } }),
    );
    vi.stubGlobal('fetch', storage);
  });

  it('is on in wrangler.toml', () => expect(setting.split(',')).toContain('document'));

  it('sends no file before the check, whoever asks', async () => {
    const { env } = makeEnv(LIVE);
    const preview = { headers: { 'User-Agent': 'facebookexternalhit/1.1' }, cf: { asn: 32934 } };
    for (const options of [{}, { headers: await pass('new') }, { headers: await pass('few') }, preview, { method: 'HEAD' }]) {
      const res = await visit(env, { url: DOCUMENT, ...options });
      expect([res.status, res.headers.get('X-Visitor-Limit')]).toEqual([403, 'pages']);
    }
    expect(storage).not.toHaveBeenCalled();
  });

  it('asks once: a pass from a record page opens a document too', async () => {
    const { env } = makeEnv(LIVE);
    expect((await visit(env, { url: COURT_CASE })).status).toBe(403);
    const headers = { Cookie: cookieOf(await solve(env, '/courtcase/special/080-cr-0001')) };
    expect((await visit(env, { url: COURT_CASE, headers })).status).toBe(200);
    const res = await visit(env, { url: DOCUMENT, headers });
    expect([res.status, await res.text()]).toEqual([200, '%PDF+page']);
    expect((await visit(env, { url: DOCUMENT, headers: { Cookie: await memberCookie() } })).status).toBe(200);
  });

  it('stays closed without a key or with a broken counter, pass or not', async () => {
    const broken = { idFromName: (name: string) => name, get: () => { throw new Error('down'); } };
    for (const lost of [{ TURNSTILE_SITE_KEY: '' }, { TURNSTILE_SECRET_KEY: '' }, { VISITOR_COUNTER: undefined }, { VISITOR_COUNTER: broken }]) {
      const { env } = makeEnv({ ...LIVE, ...lost });
      for (const headers of [{}, await pass('checked'), { Cookie: await memberCookie() }]) {
        expect([403, 503]).toContain((await visit(env, { url: DOCUMENT, headers })).status);
      }
    }
    // The report of the test before may still arrive here; it opens nothing.
    expect(storage.mock.calls.filter(([url]) => !url.endsWith('/internal/document-opened/'))).toEqual([]);
  });

  it('says the right thing to a reader from the viewer, and leads back there', async () => {
    const { env } = makeEnv(LIVE);
    const { pathname, search } = new URL(DOCUMENT);
    for (const next of [VIEWER, pathname + search]) {
      for (const notice of ['', 'notice=check&']) {
        const html = await (await send(env, `/human-check?${notice}next=${encodeURIComponent(next)}`)).text();
        expect(html).toContain('id="check"');
        expect(html).toContain('Your page opens once the check is done.');
        expect(html).not.toContain('A lot of pages');
        expect(html).not.toContain('without-check');
      }
    }
    expect((await solve(env, VIEWER)).headers.get('Location')).toBe(VIEWER);
    // A case page has no check of its own: there the way on without it stays.
    expect(await (await send(env, '/human-check?next=%2Fcase%2Fram-case%2F')).text()).toContain('without-check');
  });
});

describe('signing in', () => {
  /** The sign-in service: a code is good once, for one account. */
  function stubAuth(sub: string | null) {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url.endsWith('/token')
        ? Response.json({ access_token: 'bearer' })
        : sub
          ? Response.json({ sub })
          : new Response('no', { status: 401 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }
  async function begin(env: unknown) {
    const res = await send(env, `/sign-in?next=${encodeURIComponent('/case/ram-case/?a=1;b#top')}`);
    return { cookie: cookieOf(res), url: new URL(res.headers.get('Location')!) };
  }
  const finish = (env: unknown, cookie: string, state: string | null) =>
    send(env, `/consultations/callback?code=c&state=${state}`, { headers: { Cookie: cookie } });

  it('counts by account, wherever it is used, and returns to the page', async () => {
    const auth = stubAuth('person-1');
    const { env, counters } = makeEnv(LIMITS);
    const { cookie, url } = await begin(env);
    expect(url.origin).toBe('https://auth.jawafdehi.org');
    expect(url.searchParams.get('scope')).not.toMatch(/email|profile/);
    const res = await finish(env, cookie, url.searchParams.get('state'));
    expect(res.headers.get('Location')).toBe('/case/ram-case/?a=1%3Bb#top');
    // The verifier matches the challenge we sent.
    const body = auth.mock.calls[0][1]!.body as URLSearchParams;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.get('code_verifier')!));
    expect(Buffer.from(digest).toString('base64url')).toBe(url.searchParams.get('code_challenge'));

    const again = await begin(env);
    const second = await finish(env, again.cookie, again.url.searchParams.get('state'));
    expect(await statuses(env, 3, { headers: { Cookie: cookieOf(res) } })).toEqual([200, 200, 200]);
    expect(await statuses(env, 3, { headers: { Cookie: cookieOf(second) }, ip: '192.0.2.77' })).toEqual([200, 200, 429]);
    expect([...counters.objects.keys()].join()).not.toContain('person-1');
    expect(res.headers.getSetCookie()[0]).toContain('Max-Age=86400;');
    expect((await readPass(SECRET, cookieOf(res), START))?.account).toBe('person-1');
    expect(res.headers.getSetCookie().join()).not.toContain('person-1');
  });

  it('gives no pass for a made-up answer, and says so', async () => {
    const { env } = makeEnv(LIMITS);
    const { cookie, url } = await begin(env);
    const auth = stubAuth(null);
    for (const state of ['0'.repeat(32), url.searchParams.get('state')]) {
      const res = await finish(env, cookie, state);
      expect(res.headers.get('Location')).toContain('/human-check?notice=sign-in');
      expect(res.headers.get('Set-Cookie')).not.toContain('visitor-pass');
    }
    // The wrong state never reached the sign-in service.
    expect(auth).toHaveBeenCalledTimes(2);
  });

  it("leaves other people's /consultations/callback to the redirect", async () => {
    const res = await send(makeEnv(LIMITS).env, '/consultations/callback?code=c&state=s');
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toContain('https://nrn.jawafdehi.org/');
  });
});

describe('one sign-in page for readers and staff', () => {
  const PUBLIC = 'urn:zitadel:iam:org:project:377760393168159088:roles';
  const INTERNAL = 'urn:zitadel:iam:org:project:377590446026654060:roles';
  const role = (...names: string[]) => Object.fromEntries(names.map((name) => [name, { org: 'jawafdehi' }]));
  const TOKEN = 'bearer-that-must-not-leak';

  /** Sign in with these claims; returns the answer to the callback. */
  async function signIn(claims: unknown, query = '', env: unknown = makeEnv(KEYS).env) {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.endsWith('/token') ? Response.json({ access_token: TOKEN }) : Response.json(claims),
    ));
    const start = await send(env, `/sign-in${query}`);
    const state = new URL(start.headers.get('Location')!).searchParams.get('state');
    return send(env, `/consultations/callback?code=c&state=${state}`, { headers: { Cookie: cookieOf(start) } });
  }
  const to = (res: Response) => res.headers.get('Location')!;
  const staffTarget = (res: Response) => {
    expect(to(res)).toMatch(/^\/admin\/login#/);
    return Object.fromEntries(new URLSearchParams(to(res).split('#')[1]));
  };
  const admin = { sub: 'p1', [PUBLIC]: role('admin'), [INTERNAL]: role('admin', 'staff') };

  it.each(['admin', 'caseworker', 'moderator', 'readonly'])('sends a %s on to the staff sign-in, with a reader pass', async (name) => {
    const res = await signIn({ sub: 'p1', [PUBLIC]: role(name), [INTERNAL]: role('staff') });
    expect(staffTarget(res)).toEqual({ start: 'p1', next: '' });
    expect(res.headers.get('Set-Cookie')).toContain('__Host-visitor-pass=member.');
  });

  it('keeps the page staff asked for, query included', async () => {
    const next = '/admin/reviews?state=open&page=2#row';
    expect(staffTarget(await signIn(admin, `?next=${encodeURIComponent(next)}`)).next).toBe(next);
  });

  it('lets the page know that a reader is signed in, but not staff, and says no more', async () => {
    const sign = (res: Response) => res.headers.getSetCookie().filter((cookie) => cookie.startsWith('signed-in='));
    expect(sign(await signIn({ sub: 'p2' }))).toEqual(['signed-in=1; Max-Age=86400; Path=/; Secure; SameSite=Lax']);
    // Clears a reader's, left from before.
    expect(sign(await signIn(admin))).toEqual(['signed-in=; Max-Age=0; Path=/; Secure; SameSite=Lax']);
  });

  it('sends a reader back to the page, or home', async () => {
    expect(to(await signIn({ sub: 'p2' }, '?next=%2Fcase%2Fram-case%2F'))).toBe('/case/ram-case/');
    expect(to(await signIn({ sub: 'p2' }))).toBe('/');
  });

  it.each([
    ['missing', {}],
    ['null', { [PUBLIC]: null, [INTERNAL]: null }],
    ['text', { [PUBLIC]: 'admin', [INTERNAL]: 'staff' }],
    ['a list', { [PUBLIC]: ['admin'], [INTERNAL]: ['staff'] }],
    ['of an unknown role', { [PUBLIC]: role('job_poller'), [INTERNAL]: role('staff') }],
    ['without the staff client’s project', { [PUBLIC]: role('caseworker') }],
  ])('signs in as a reader when the roles are %s', async (_, claims) => {
    const res = await signIn({ sub: 'p3', ...claims });
    expect(to(res)).toBe('/');
    expect(res.headers.get('Set-Cookie')).toContain('__Host-visitor-pass=member.');
  });

  it.each(['/admin', '/admin/reviews?page=2', '/Admin/', '/%61dmin'])('never sends an account without access round to %s again', async (next) => {
    for (const claims of [{ sub: 'p4' }, { sub: 'p4', [PUBLIC]: role('caseworker') }]) {
      const res = await signIn(claims, `?next=${encodeURIComponent(next)}`);
      expect(to(res)).toMatch(/^\/sign-in\?no-access=1&next=/);
      const page = await send(makeEnv(KEYS).env, to(res));
      expect(page.status).toBe(403);
      const html = await page.text();
      expect(html).toContain('Staff access only');
      expect(html).toContain('कर्मचारीका लागि मात्र');
      expect(html).not.toContain('misuse of information');
      expect(html).toContain('href="/sign-in?choose=1&amp;next=%2F');
    }
  });

  it('is not fooled by a path that only starts like /admin', async () => {
    expect(to(await signIn({ sub: 'p5' }, '?next=%2Fadministration'))).toBe('/administration');
  });

  it.each(['https://evil.example/', '//evil.example/admin', '/\\evil.example', 'javascript:alert(1)'])('never passes %s on to staff', async (next) => {
    expect(staffTarget(await signIn(admin, `?next=${encodeURIComponent(next)}`)).next).toBe('/');
  });

  it('asks which account when told to, and only then', async () => {
    const prompt = async (path: string) =>
      new URL(to(await send(makeEnv(KEYS).env, path))).searchParams.get('prompt');
    expect(await prompt('/sign-in?choose=1')).toBe('select_account');
    expect(await prompt('/sign-in')).toBeNull();
  });

  it('still lets staff in without the limits secret', async () => {
    const res = await send(makeEnv().env, '/sign-in?next=%2Fadmin%2Freviews');
    expect(staffTarget(res)).toEqual({ start: '', next: '/admin/reviews' });
    const again = await send(makeEnv().env, '/sign-in?choose=1');
    expect(staffTarget(again)).toEqual({ start: '', next: '', choose: '1' });
  });

  it('never lets the access token out: not in an answer, not in a log', async () => {
    const answers: Response[] = [await signIn(admin), await signIn({ sub: 'p6' }), await signIn({})];
    // Answers that are not JSON: a parse error would quote them.
    for (const broken of ['/token', '/userinfo']) {
      const { env } = makeEnv(KEYS);
      const start = await send(env, '/sign-in');
      const state = new URL(to(start)).searchParams.get('state');
      vi.stubGlobal('fetch', vi.fn(async (url: string) =>
        url.endsWith(broken) ? new Response(TOKEN) : Response.json({ access_token: TOKEN }),
      ));
      answers.push(await send(env, `/consultations/callback?code=c&state=${state}`, { headers: { Cookie: cookieOf(start) } }));
      expect(to(answers.at(-1)!)).toContain('/human-check?notice=sign-in');
    }
    for (const res of answers) {
      expect(JSON.stringify([...res.headers]) + (await res.text())).not.toContain('bearer-that');
    }
    expect(warn).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('bearer-that');
  });

  it('signs out only for our own pages, and clears every cookie of the sign-in', async () => {
    const { env } = makeEnv(KEYS);
    const post = (headers: Record<string, string>) => send(env, '/sign-out', { method: 'POST', headers });
    const res = await post({ Origin: 'https://jawafdehi.org' });
    expect(res.status).toBe(204);
    expect(res.headers.getSetCookie()).toEqual([
      '__Host-visitor-pass=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax',
      '__Host-reader-token=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax',
      'signed-in=; Max-Age=0; Path=/; Secure; SameSite=Lax',
    ]);
    for (const headers of [{}, { Origin: 'https://evil.example' }, { Origin: 'null' }] as Record<string, string>[]) {
      const refused = await post(headers);
      expect([refused.status, refused.headers.get('Set-Cookie')]).toEqual([403, null]);
    }
    expect((await send(env, '/sign-out')).status).toBe(405);
  });
});

describe('the pass for the API', () => {
  const ON = { ...KEYS, READER_PASS_SECRET: 'shared', VISITOR_READER_PASSES: '2', VISITOR_READER_PASSES_UNCHECKED: '1' };
  const ask = async (env: unknown, level?: Pass['level'], id = 'a') =>
    send(env, '/reader-pass', {
      headers: level ? { Cookie: await signPass(SECRET, { level, id: id.repeat(32), account: 'person-1' }, START) } : {},
    });

  it('is signed as the API expects, and names no account', async () => {
    const { env } = makeEnv(ON);
    const res = await ask(env, 'checked');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = `checked.${'a'.repeat(32)}.${START / 1000 + 1800}`;
    expect(await res.text()).toBe(`${body}.${createHmac('sha256', 'shared').update(`reader-pass:v1:${body}`).digest('hex')}`);
    expect(await (await ask(env, 'member', 'e')).text()).toMatch(/^member\.e{32}\.\d+\.[0-9a-f]{64}$/);
  });

  it('gives a browser without the check one too, and the cookie it is counted by', async () => {
    const { env } = makeEnv(ON);
    const res = await ask(env);
    const id = (await readPass(SECRET, cookieOf(res), START))!.id;
    expect(await res.text()).toContain(`checked.${id}.`);
    const again = await send(env, '/reader-pass', { headers: { Cookie: cookieOf(res) } });
    expect([again.status, again.headers.get('Set-Cookie')]).toEqual([200, null]);
    // The next one on this address does the check first.
    expect([(await ask(env)).status, (await ask(env, 'new', 'b')).status, (await ask(env, 'few', 'd')).status]).toEqual([403, 403, 403]);
  });

  it('stops an address that keeps solving checks, but not a renewal or an account', async () => {
    const { env } = makeEnv(ON);
    const seen: number[] = [];
    for (const id of ['a', 'b', 'a', 'd']) seen.push((await ask(env, 'checked', id)).status);
    expect(seen).toEqual([200, 200, 200, 429]);
    expect((await ask(env, 'member', 'e')).status).toBe(200);
  });

  it('is off without the shared secret, and closed when the counter is broken', async () => {
    expect((await ask(makeEnv(KEYS).env, 'checked')).status).toBe(404);
    expect((await ask(makeEnv({ ...ON, VISITOR_COUNTER: undefined }).env, 'checked')).status).toBe(503);
  });
});

describe('failing open', () => {
  it.each([
    ['throws', async () => Promise.reject(new Error('boom'))],
    ['never answers', () => new Promise(() => {})],
  ])('serves the page when the counter %s, and logs no address', async (_, hit) => {
    const { env } = makeEnv({ VISITOR_COUNTER: { idFromName: (name: string) => name, get: () => ({ hit }) } });
    expect((await visit(env)).status).toBe(200);
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0])).toContain('[visitor-limits] counter failed');
    expect(String(warn.mock.calls[0])).not.toContain(VISITOR);
  });

  it('serves the page when the binding is missing', async () => {
    expect((await visit(makeEnv({ VISITOR_COUNTER: undefined }).env)).status).toBe(200);
  });
});

it('names the unit of every wait, singular where it is one', () => {
  const texts = [1, 42, 59.5, 60, 61, 3540, 3541, 7200].map((s) => waitText(Math.ceil(s), false));
  expect(texts).toEqual(['1 second', '42 seconds', '1 minute', '1 minute', '2 minutes', '59 minutes', '1 hour', '2 hours']);
  expect([42, 300, 7200].map((s) => waitText(s, true))).toEqual(['४२ सेकेन्ड', '५ मिनेट', '२ घण्टा']);
});

it('wrangler.toml sets every number, or the limits would be off', () => {
  const toml = readFileSync(join(__dirname, '../../wrangler.toml'), 'utf8');
  for (const name of Object.keys(NUMBERS)) {
    const value = new RegExp(`^${name} = "(.+)"$`, 'm').exec(toml)?.[1];
    expect([name, value]).toEqual([name, expect.stringMatching(/DOCUMENTS|PASSES/.test(name) ? /^\d+$/ : /^\d+\/\d+\/\d+$/)]);
  }
});

it('the two wrangler files agree on the counter', () => {
  const read = (name: string) => readFileSync(join(__dirname, '../..', name), 'utf8');
  const name = /^name = "(.+)"$/m.exec(read('wrangler.visitor-counter.toml'))![1];
  expect(read('wrangler.toml')).toContain(`script_name = "${name}"`);
});
