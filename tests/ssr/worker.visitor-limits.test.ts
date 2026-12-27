// SPDX-License-Identifier: Hippocratic-3.0
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import worker from '../../worker';
import { VisitorCounter } from '../../worker/visitor-counter';
import { DAY_MS, isSearchCrawler, signPass, verifyPass, visitorKey } from '../../worker/visitor-limits';
import { bundle } from '../support/edge-bundle-stub';

// Addresses are from the documentation ranges (RFC 5737, RFC 3849).
const VISITOR = '192.0.2.10';
const PAGE = 'https://jawafdehi.org/case/ram-case/';
const SECRET = 'test-secret';
const KEYS = { TURNSTILE_SITE_KEY: 'test-site-key', TURNSTILE_SECRET_KEY: SECRET };
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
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
    VISITOR_LIMITS: 'on',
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

describe('the three windows', () => {
  it('serves 20 cached pages a minute, refuses the 21st, and recovers', async () => {
    const render = vi.spyOn(bundle, 'render');
    const { env } = makeEnv();
    expect(await statuses(env, 20)).toEqual(Array(20).fill(200));

    const refused = await visit(env);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBe('60');
    expect(refused.headers.get('Cache-Control')).toBe('no-store');
    expect(refused.headers.get('X-Robots-Tag')).toBe('noindex');
    const html = await refused.text();
    expect(html).toContain('धेरै पृष्ठ खोलिए');
    expect(html).toContain('Too many pages');
    expect(html).toContain('href="/admin/login"');
    expect(html).not.toContain('cf-turnstile');
    expect(render).not.toHaveBeenCalled();

    vi.setSystemTime(START + 60_000);
    expect((await visit(env)).status).toBe(200);
  });

  it('refuses the 201st page in an hour and the 601st in a day', async () => {
    const { env } = makeEnv();
    let now = START;
    const batch = async () => {
      expect(await statuses(env, 20)).toEqual(Array(20).fill(200));
      vi.setSystemTime((now += 60_000));
    };
    for (let hour = 0; hour < 3; hour += 1) {
      for (let i = 0; i < 10; i += 1) await batch();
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
    expect(await statuses(makeEnv({ VISITOR_LIMIT_MINUTE: '2' }).env, 3)).toEqual([200, 200, 429]);
    const off = makeEnv({ VISITOR_LIMITS: 'off', VISITOR_LIMIT_MINUTE: '1' });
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
  it('counts original files together with record pages, and HEAD like GET', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('%PDF')));
    const { env } = makeEnv({ VISITOR_LIMIT_MINUTE: '2' });
    const url = `https://jawafdehi.org/document-preview?url=${encodeURIComponent('https://s3.jawafdehi.org/a.pdf')}`;
    expect((await visit(env, { method: 'HEAD' })).status).toBe(200);
    expect((await visit(env, { url })).status).toBe(200);
    expect((await visit(env, { url })).status).toBe(429);
  });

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

    const { env } = makeEnv({ VISITOR_LIMIT_MINUTE: '1' });
    expect((await visit(env, { ip: '2001:db8:1:2::1' })).status).toBe(200);
    expect((await visit(env, { ip: '2001:db8:1:2:ffff::2' })).status).toBe(429);
    expect((await visit(env, { ip: '2001:db8:1:3::1' })).status).toBe(200);
  });
});

describe('search engines and link previews', () => {
  it.each([
    ['Cloudflare says search engine', { verifiedBotCategory: 'Search Engine Crawler' }],
    ['Cloudflare says page preview', { verifiedBotCategory: 'Page Preview' }],
    ["Meta's own network", { asn: 32934 }],
  ])('never limits: %s', async (_, cf) => {
    const { env } = makeEnv({ VISITOR_LIMIT_MINUTE: '1' });
    expect(await statuses(env, 5, { cf })).toEqual(Array(5).fill(200));
  });

  it('lets a real Googlebot past the limit, and not a fake one', async () => {
    stubDns({
      'PTR 10.2.0.192.in-addr.arpa': 'crawl-192-0-2-10.googlebot.com.',
      'A crawl-192-0-2-10.googlebot.com': VISITOR,
      // This one's owner can write any PTR, but Google's name does not point back.
      'PTR 11.2.0.192.in-addr.arpa': 'crawl-192-0-2-11.googlebot.com.',
      'PTR 12.2.0.192.in-addr.arpa': '12.2.0.192.bc.googleusercontent.com.',
    });
    const { env } = makeEnv({ VISITOR_LIMIT_MINUTE: '1' });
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
    expect(await isSearchCrawler(GOOGLEBOT, '2001:db8::1')).toBe(false);
    vi.stubGlobal('fetch', dns);
    dns.mockClear();
    expect(await isSearchCrawler('Mozilla/5.0 Chrome/140.0', VISITOR)).toBe(false);
    expect(dns).not.toHaveBeenCalled();
  });
});

describe('the human check', () => {
  const post = (env: unknown, next = '/case/ram-case/') =>
    worker.fetch(
      new Request('https://jawafdehi.org/human-check', {
        method: 'POST',
        headers: { 'CF-Connecting-IP': VISITOR, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ 'cf-turnstile-response': 'token', next }).toString(),
      }),
      env as never,
    );

  it('lifts the minute limit but not the hour or day limit', async () => {
    const siteverify = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ success: true }));
    vi.stubGlobal('fetch', siteverify);
    const { env } = makeEnv({ ...KEYS, VISITOR_LIMIT_MINUTE: '1', VISITOR_LIMIT_HOUR: '3' });
    await visit(env);
    const refused = await visit(env);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Content-Security-Policy')).toContain('frame-src https://challenges.cloudflare.com');
    expect(await refused.text()).toContain('data-sitekey="test-site-key"');

    const solved = await post(env);
    expect(solved.status).toBe(303);
    expect(solved.headers.get('Location')).toBe(PAGE);
    expect(Object.fromEntries(siteverify.mock.calls[0][1].body as URLSearchParams)).toEqual({
      secret: SECRET,
      response: 'token',
      remoteip: VISITOR,
    });
    const cookie = solved.headers.get('Set-Cookie')!;
    expect(cookie).toMatch(/; Secure; HttpOnly; SameSite=Lax$/);

    const headers = { Cookie: `theme=dark; ${cookie.split(';')[0]}` };
    expect(await statuses(env, 3, { headers })).toEqual([200, 200, 429]);
    // At the hour limit there is nothing left to solve.
    expect(await (await visit(env, { headers })).text()).not.toContain('cf-turnstile');
  });

  it('gives no pass when Cloudflare rejects the token or cannot be reached', async () => {
    const { env } = makeEnv(KEYS);
    for (const siteverify of [
      async () => Response.json({ success: false }),
      async () => Promise.reject(new Error('down')),
    ]) {
      vi.stubGlobal('fetch', vi.fn(siteverify));
      const res = await post(env, '"><script>alert(1)</script>');
      expect(res.status).toBe(429);
      expect(res.headers.get('Set-Cookie')).toBeNull();
      expect(await res.text()).not.toContain('<script>alert');
    }
  });

  it('never redirects off the site, and is off without a secret', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ success: true })));
    const { env } = makeEnv(KEYS);
    for (const next of ['https://evil.example/', '//evil.example/', 'javascript:alert(1)']) {
      expect((await post(env, next)).headers.get('Location')).toBe('https://jawafdehi.org/');
    }
    expect((await post(makeEnv().env)).status).toBe(404);
  });

  it('refuses an expired, forged or borrowed pass', async () => {
    const pass = await signPass(SECRET, VISITOR, START);
    const check = (value: string, visitor = VISITOR, now = START, secret = SECRET) =>
      verifyPass(secret, visitor, `__Host-human-pass=${value}`, now);
    const [expires, signature] = pass.split('.');
    expect(await check(pass)).toBe(true);
    expect(await check(pass, VISITOR, START + 3_600_000)).toBe(false);
    expect(await check(pass, '192.0.2.11')).toBe(false);
    expect(await check(pass, VISITOR, START, 'other-secret')).toBe(false);
    expect(await check(`${Number(expires) + 9999}.${signature}`)).toBe(false);
    expect(await check(`${expires}.${'0'.repeat(64)}`)).toBe(false);
    expect(await verifyPass(SECRET, VISITOR, null, START)).toBe(false);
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

it('the two wrangler files agree on the counter', () => {
  const read = (name: string) => readFileSync(join(__dirname, '../..', name), 'utf8');
  const name = /^name = "(.+)"$/m.exec(read('wrangler.visitor-counter.toml'))![1];
  expect(read('wrangler.toml')).toContain(`script_name = "${name}"`);
});
