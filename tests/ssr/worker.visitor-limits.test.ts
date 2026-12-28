// SPDX-License-Identifier: Hippocratic-3.0
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import worker from '../../worker';
import { VisitorCounter } from '../../worker/visitor-counter';
import { DAY_MS, isSearchCrawler, readPass, signPass, visitorKey, type Pass } from '../../worker/visitor-limits';
import { bundle } from '../support/edge-bundle-stub';

// Addresses are from the documentation ranges (RFC 5737, RFC 3849).
const VISITOR = '192.0.2.10';
const PAGE = 'https://jawafdehi.org/case/ram-case/';
const COURT_CASE = 'https://jawafdehi.org/courtcase/special/080-cr-0001';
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
    expect(html).toContain('सीमा पुग्यो');
    expect(html).toContain('You have reached the page limit');
    // No keys: waiting is the only way on, so nothing else is offered.
    expect(html).not.toContain('id="check"');
    expect(html).not.toContain('id="sign-in"');
    expect(render).not.toHaveBeenCalled();

    vi.setSystemTime(START + 60_000);
    expect((await visit(env)).status).toBe(200);
  });

  it('refuses the 101st page in an hour and the 501st in a day', async () => {
    const { env } = makeEnv();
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
    expect(await statuses(makeEnv({ VISITOR_LIMIT_ANONYMOUS: '2/200/600' }).env, 3)).toEqual([200, 200, 429]);
    const off = makeEnv({ VISITOR_LIMITS: 'off', VISITOR_LIMIT_ANONYMOUS: '1/200/600' });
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
    const { env } = makeEnv({ VISITOR_LIMIT_ANONYMOUS: '2/200/600' });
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

    const { env } = makeEnv({ VISITOR_LIMIT_ANONYMOUS: '1/200/600' });
    expect((await visit(env, { ip: '2001:db8:1:2::1' })).status).toBe(200);
    expect((await visit(env, { ip: '2001:db8:1:2:ffff::2' })).status).toBe(429);
    expect((await visit(env, { ip: '2001:db8:1:3::1' })).status).toBe(200);
  });
});

describe('search engines and link previews', () => {
  const FACEBOOK = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';
  it.each([
    ['a search engine Cloudflare verified', 'DuckDuckBot/1.1', { verifiedBotCategory: 'Search Engine Crawler' }],
    ["Facebook's link preview from Meta's network", FACEBOOK, { asn: 32934 }],
  ])('never stops %s', async (_, name, cf) => {
    const { env } = makeEnv({ ...KEYS, VISITOR_LIMIT_ANONYMOUS: '1/200/600', VISITOR_CHECK_FIRST: 'courtcase' });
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
    const { env } = makeEnv({ ...KEYS, VISITOR_LIMIT_ANONYMOUS: '1/200/600', VISITOR_CHECK_FIRST: 'courtcase' });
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
    const { env } = makeEnv({ VISITOR_LIMIT_ANONYMOUS: '1/200/600' });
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

const LIMITS = { ...KEYS, VISITOR_LIMIT_ANONYMOUS: '1/2/3', VISITOR_LIMIT_CHECKED: '2/4/6', VISITOR_LIMIT_SIGNED_IN: '5/9/9' };
const send = (env: unknown, path: string, init: RequestInit = {}) =>
  worker.fetch(
    new Request(`https://jawafdehi.org${path}`, {
      ...init,
      headers: { 'CF-Connecting-IP': VISITOR, ...(init.headers as Record<string, string>) },
    }),
    env as never,
  );
const post = (env: unknown, fields: Record<string, string>) =>
  send(env, '/human-check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });
const cookieOf = (res: Response) => res.headers.getSetCookie()[0].split(';')[0];
const solve = (env: unknown, next = '/case/ram-case/') => post(env, { 'cf-turnstile-response': 'token', next });

describe('the human check', () => {
  it('moves one browser to its own, higher limits, the day limit included', async () => {
    const siteverify = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ success: true }));
    vi.stubGlobal('fetch', siteverify);
    const { env } = makeEnv(LIMITS);
    for (let i = 0; i < 3; i += 1) {
      await visit(env);
      vi.setSystemTime(START + (i + 1) * 3_600_000);
    }
    // The address has used up its day.
    const refused = await visit(env);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('Retry-After'))).toBeGreaterThan(3600 * 20);
    expect(refused.headers.get('Content-Security-Policy')).toContain('frame-src https://challenges.cloudflare.com');
    const html = await refused.text();
    expect(html).toContain('data-key="test-site-key"');
    expect(html).toContain('data-next="/case/ram-case/"');

    const solved = await solve(env);
    expect(solved.status).toBe(303);
    expect(solved.headers.get('Location')).toBe('/case/ram-case/');
    expect(Object.fromEntries(siteverify.mock.calls[0][1].body as URLSearchParams)).toEqual({
      secret: SECRET,
      response: 'token',
      remoteip: VISITOR,
    });
    expect(solved.headers.getSetCookie()[0]).toMatch(/; Max-Age=86400; Path=\/; Secure; HttpOnly; SameSite=Lax$/);

    const headers = { Cookie: `a=b; ${cookieOf(solved)}` };
    expect(await statuses(env, 3, { headers })).toEqual([200, 200, 429]);
    // A second person on the same address has their own allowance.
    const other = { Cookie: cookieOf(await solve(env)) };
    expect(await statuses(env, 2, { headers: other })).toEqual([200, 200]);
    // Another check would not help at this limit; signing in would.
    const over = await (await visit(env, { headers })).text();
    expect(over).not.toContain('id="check"');
    expect(over).toContain('id="sign-in"');
    // The phone changes address: same browser, same count.
    expect((await visit(env, { headers, ip: '192.0.2.99' })).status).toBe(429);
  });

  it('caps an address that keeps solving checks', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ success: true })));
    const { env } = makeEnv({ ...LIMITS, VISITOR_LIMIT_CHECKED_ADDRESS_DAY: '3' });
    const seen: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      seen.push((await visit(env, { headers: { Cookie: cookieOf(await solve(env)) } })).status);
    }
    expect(seen).toEqual([200, 200, 200, 429]);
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
    expect(await statuses(env, 2)).toEqual([200, 429]);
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
    expect((await send(makeEnv().env, '/sign-in')).status).toBe(404);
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
    expect(html).toContain('id="sign-in"');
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
    expect(html).toContain('as many court cases');
    // Neither would open another court case.
    expect(html).not.toContain('id="check"');
    expect(html).not.toContain('id="sign-in"');
    expect((await visit(env, { headers })).status).toBe(200);
    vi.setSystemTime(START + 3_600_000);
    expect((await visit(env, { url: COURT_CASE, headers })).status).toBe(200);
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
