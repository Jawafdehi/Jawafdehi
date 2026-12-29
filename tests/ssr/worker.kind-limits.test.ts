// SPDX-License-Identifier: Hippocratic-3.0
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import worker from '../../worker';
import { forgetPublishedRecords } from '../../worker/published-records';
import { VisitorCounter } from '../../worker/visitor-counter';
import { signPass, type Pass } from '../../worker/visitor-limits';

const SECRET = 'test-secret';
// 05:45 in Nepal; midnight there is 18:15 UTC.
const START = Date.parse('2026-12-27T00:00:00Z');
const HOUR = 3_600_000;
const vars = Object.fromEntries(
  [...readFileSync('wrangler.toml', 'utf8').matchAll(/^((?:VISITOR|TURNSTILE)_\w+) = "(.*)"$/gm)].map(([, name, value]) => [name, value]),
);
const code = (record: string) => createHash('sha256').update(record).digest('hex').slice(0, 16);
const PUBLISHED = { material: [code('material/ciaa/linked')], courtcase: [code('courtcase/special/080-cr-0001')], entity: [code('entity/person/ram')] };

let page: () => Response;
let api: ReturnType<typeof vi.fn>;
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers({ now: START, toFake: ['Date'] });
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  forgetPublishedRecords();
  page = () => new Response('page');
  api = vi.fn(async () => Response.json({ records: PUBLISHED }));
  vi.stubGlobal('fetch', api);
  vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The settings of wrangler.toml, switched on. The minute limits are out of the way. */
function makeEnv(extra: Record<string, unknown> = {}) {
  const stores = new Map<string, Map<string, unknown>>();
  const get = (name: unknown) => {
    const store = stores.get(name as string) ?? new Map<string, unknown>();
    stores.set(name as string, store);
    const kv = { get: (key: string) => store.get(key), put: (key: string, value: unknown) => store.set(key, value) };
    return new VisitorCounter({ storage: { kv, setAlarm: async () => {}, deleteAll: async () => store.clear() } }, {});
  };
  const env = {
    ...vars,
    ASSETS: { fetch: async (request: Request) => new Response('shell', { status: new URL(request.url).pathname === '/' ? 200 : 404 }) },
    TURNSTILE_SECRET_KEY: SECRET,
    EDGE_SSR_API_SECRET: 'edge',
    VISITOR_KIND_LIMITS: 'on',
    VISITOR_CHECK_FIRST: '',
    VISITOR_LIMIT_NO_COOKIE: '999/999/999',
    VISITOR_LIMIT_CHECKED: '999/100/500',
    VISITOR_LIMIT_CHECKED_ADDRESS: '9999/9999/9999',
    VISITOR_LIMIT_SIGNED_IN: '9999/100/500',
    VISITOR_COUNTER: { idFromName: (name: string) => name, get },
    ...extra,
  };
  return { env, stores };
}
type Who = Partial<Pass> | null;
async function open(env: unknown, path: string, who: Who = {}, headers: Record<string, string> = {}, cf: object = {}) {
  const pass = who && (await signPass(SECRET, { level: 'checked', id: 'a'.repeat(32), account: 'p1', ...who }, Date.now()));
  const request = new Request(`https://jawafdehi.org${path}`, {
    headers: { 'CF-Connecting-IP': '192.0.2.10', ...(pass ? { Cookie: pass } : {}), ...headers },
  });
  Object.defineProperty(request, 'cf', { value: cf });
  return worker.fetch(request, env as never, { exports: { EdgePages: { fetch: async () => page() } } } as never);
}
/** How many of `n` different records open. */
async function opened(env: unknown, path: (i: number) => string, n: number, who: Who = {}) {
  let count = 0;
  for (let i = 0; i < n; i += 1) count += (await open(env, path(i), who)).status === 200 ? 1 : 0;
  return count;
}
const doc = (i: number | string) => `/material/ciaa/${i}`;
const court = (i: number | string) => `/courtcase/supreme/080-cr-${i}`;
const person = (i: number) => `/entity/person/p${i}/`;
const aCase = (i: number) => `/case/c${i}/`;

describe('limits for each kind of record', () => {
  it('opens 5 documents and 25 court cases a day signed out, and one kind does not use up another', async () => {
    const { env } = makeEnv();
    expect(await opened(env, doc, 7)).toBe(5);
    expect(await opened(env, court, 7)).toBe(5);
    let total = 5;
    for (let hour = 1; hour <= 6; hour += 1) {
      vi.setSystemTime(START + hour * HOUR + hour);
      total += await opened(env, (i) => court(`${hour}-${i}`), 7);
    }
    expect(total).toBe(25);
    expect(await opened(env, person, 101)).toBe(100);
    expect(await opened(env, aCase, 101)).toBe(100);
    // The documents come back at midnight in Nepal, not before.
    vi.setSystemTime(START + 18 * HOUR);
    expect((await open(env, doc(6))).status).toBe(429);
    vi.setSystemTime(START + 18.25 * HOUR);
    expect((await open(env, doc(6))).status).toBe(200);
  });

  it('says what is used up, and offers the way on that helps', async () => {
    const { env } = makeEnv();
    await opened(env, doc, 5);
    const documents = await (await open(env, doc(6))).text();
    expect(documents).toContain("You've opened today's 5 documents");
    expect(documents).toContain('href="/sign-in?next=%2Fmaterial%2Fciaa%2F6"');
    await opened(env, court, 5);
    const cases = await (await open(env, court(6))).text();
    expect(cases).toContain('href="/sign-in?next=');
    expect(cases).not.toContain('id="check"');
  });

  it('counts a record once a day, however it is written', async () => {
    const { env } = makeEnv();
    await opened(env, court, 5);
    for (const path of [court(0), `${court(0)}?tab=1`, `${court(0)}/`, '/courtcase/supreme/080-CR-0']) {
      expect((await open(env, path)).status, path).toBe(200);
    }
    expect((await open(env, court(5))).status).toBe(429);
  });

  it('counts nothing that a published case names', async () => {
    const { env, stores } = makeEnv();
    await opened(env, doc, 5);
    await opened(env, court, 5);
    for (const path of [doc('linked'), '/courtcase/special/080-cr-0001', '/entity/person/ram/']) {
      expect((await open(env, path)).status, path).toBe(200);
    }
    expect([...stores.keys()].some((name) => name.endsWith(':kind:entity'))).toBe(false);
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith('https://api.jawafdehi.org/api/internal/published-records/', expect.objectContaining({
      headers: expect.objectContaining({ 'X-Jawafdehi-Edge-Secret': 'edge' }),
    }));
  });

  it('knows a published record in every spelling the API accepts', async () => {
    const { env } = makeEnv();
    await opened(env, doc, 5);
    await opened(env, court, 5);
    const nepali = encodeURIComponent('०८०-cr-०००१');
    for (const path of ['/courtcase/special/080-CR-0001', '/courtcase/special/80-cr-1', `/courtcase/special/${nepali}`, '/material/ciaa/LINKED']) {
      expect((await open(env, path)).status, path).toBe(200);
    }
    expect((await open(env, '/courtcase/special/080-cr-0002')).status).toBe(429);
  });

  it.each([
    [{ level: 'member' }, 50],
    [{ level: 'member', role: 'staff' }, 60],
    [{ level: 'member', role: 'admin' }, 60],
  ] as const)('gives %o %i of 60 court cases an hour', async (who, expected) => {
    expect(await opened(makeEnv().env, court, 60, who)).toBe(expected);
  });

  it('counts by address without a cookie, then leads to the check', async () => {
    const { env } = makeEnv();
    expect(await opened(env, doc, 7, null)).toBe(5);
    expect(await (await open(env, doc(8), null)).text()).toContain('id="check"');
    expect(await opened(env, doc, 1, { level: 'few', id: 'b'.repeat(32) })).toBe(1);
    expect((await open(env, doc(8), { level: 'few', id: 'c'.repeat(32) })).status).toBe(429);
    // A neighbour who did the check has five of their own.
    expect(await opened(env, (i) => doc(`n${i}`), 6, { id: 'd'.repeat(32) })).toBe(5);
  });

  it('gives back a record that could not be shown', async () => {
    const { env } = makeEnv();
    await open(env, doc(0));
    // The page's fallback finds nothing either.
    api.mockImplementation(async () => new Response('', { status: 500 }));
    for (const status of [301, 404, 503]) {
      page = () => new Response(null, { status, headers: { 'X-Edge-SSR': 'not-found', Location: '/x' } });
      await open(env, doc(`failed-${status}`));
    }
    page = () => new Response('page');
    expect(await opened(env, doc, 7)).toBe(5);
  });

  it('charges a page refused for another reason to nobody', async () => {
    const { env } = makeEnv({ VISITOR_LIMIT_CHECKED: '1/100/500' });
    expect(await opened(env, doc, 4)).toBe(1);
    for (let minute = 1; minute <= 4; minute += 1) {
      vi.setSystemTime(START + minute * 60_000);
      expect((await open(env, doc(minute))).status).toBe(200);
    }
  });

  it('gives the record back when another request took the last page in between', async () => {
    const { env, stores } = makeEnv();
    const real = env.VISITOR_COUNTER as { get: (name: unknown) => VisitorCounter };
    const get = (name: unknown) => {
      const counter = real.get(name);
      const hit = counter.hit.bind(counter);
      counter.hit = (limits, record) => (record ? { over: 'minute', retryAfter: 60 } : hit(limits, record));
      return counter;
    };
    expect((await open({ ...env, VISITOR_COUNTER: { ...real, get } }, doc(1))).status).toBe(429);
    const [, store] = [...stores].find(([name]) => name.endsWith(':kind:material'))!;
    expect(store.get('reads')).toEqual([]);
  });

  it('stores no record name and no account', async () => {
    const { env, stores } = makeEnv();
    await open(env, doc('secret-name'), { level: 'member', account: 'person-1' });
    const stored = JSON.stringify([...stores].map(([name, store]) => [name, ...store]));
    expect(stored).toContain('reads');
    expect(stored).not.toMatch(/secret-name|person-1/);
    // Our addresses are public, so a plain hash of one would tell which it was.
    expect(stored).not.toContain(code('material/ciaa/secret-name'));
  });

  it('keeps the page limits until the list of published records has loaded, and the last list after that', async () => {
    const { env } = makeEnv();
    for (const answer of [new Response('', { status: 404 }), Response.json({ records: { ...PUBLISHED, entity: undefined } }), Response.json({ records: { material: [], courtcase: [], entity: [] } })]) {
      forgetPublishedRecords();
      api.mockImplementation(async () => answer);
      expect(await opened(env, doc, 7)).toBe(7);
      // Not unlimited: today's cap on court cases holds.
      expect(await opened(makeEnv().env, court, 52)).toBe(50);
    }
    vi.setSystemTime(START + 61_000);
    api.mockImplementation(async () => Response.json({ records: PUBLISHED }));
    expect(await opened(env, doc, 7)).toBe(5);
    vi.setSystemTime(START + HOUR);
    api.mockImplementation(async () => new Response('', { status: 500 }));
    expect([(await open(env, doc(9))).status, (await open(env, doc('linked'))).status]).toEqual([429, 200]);
  });

  it('does not hold earlier views against a reader when the list is missing for a moment', async () => {
    const { env } = makeEnv();
    const staff = { level: 'member', role: 'staff' } as const;
    expect(await opened(env, doc, 120, staff)).toBe(120);
    forgetPublishedRecords();
    api.mockImplementation(async () => new Response('', { status: 503 }));
    expect((await open(env, doc('next'), staff)).status).toBe(200);
  });

  it('still asks for the check first', async () => {
    const { env } = makeEnv({ VISITOR_CHECK_FIRST: vars.VISITOR_CHECK_FIRST });
    expect((await open(env, doc(1), null)).status).toBe(403);
    expect((await open(env, doc('linked'), { level: 'new' })).status).toBe(403);
  });
});

describe('AI crawlers', () => {
  const AI = { 'User-Agent': 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)' };

  it('read published cases, and nothing else', async () => {
    const { env } = makeEnv({ VISITOR_AI_CRAWLERS: 'on' });
    for (const path of ['/case/ram-case/', '/sitemap.xml']) expect((await open(env, path, null, AI)).status, path).toBe(200);
    for (const path of [doc(1), court(1), person(1), '/series/x/', '/', '/search/', '/case/a/b', '/document-preview?url=x', '/reader-pass']) {
      expect((await open(env, path, null, AI)).status, path).toBe(403);
    }
  });

  it("leave out Meta's fetcher, which our own posts need", async () => {
    const { env } = makeEnv({ VISITOR_AI_CRAWLERS: 'on' });
    expect((await open(env, '/', null, { 'User-Agent': 'meta-externalagent/1.1' })).status).not.toBe(403);
  });

  it('get no way round the check for a listed network', async () => {
    const { env } = makeEnv({ VISITOR_AI_CRAWLERS: 'on' });
    expect((await open(env, '/case/ram-case/', null, AI, { asn: 45102 })).status).toBe(403);
  });

  it('are limited by address, without a cookie or a check', async () => {
    const { env } = makeEnv({ VISITOR_AI_CRAWLERS: 'on', VISITOR_LIMIT_CHECKED_ADDRESS: '2/9/9' });
    const first = await open(env, aCase(1), null, AI);
    expect([first.status, first.headers.get('Set-Cookie')]).toEqual([200, null]);
    await open(env, aCase(2), null, AI);
    const refused = await open(env, aCase(3), null, AI);
    expect(refused.status).toBe(429);
    expect(await refused.text()).not.toContain('id="check"');
  });
});

it('is all off in wrangler.toml, and then changes nothing', async () => {
  expect([vars.VISITOR_KIND_LIMITS, vars.VISITOR_AI_CRAWLERS]).toEqual(['off', 'off']);
  const { env, stores } = makeEnv({ VISITOR_KIND_LIMITS: 'off', VISITOR_AI_CRAWLERS: 'off' });
  expect(await opened(env, doc, 100)).toBe(100);
  expect((await open(env, doc(101))).status).toBe(429);
  expect((await open(env, person(1), { id: 'b'.repeat(32) }, { 'User-Agent': 'GPTBot' })).status).toBe(200);
  expect([...stores.keys()].some((name) => name.includes(':kind:'))).toBe(false);
  expect(api).not.toHaveBeenCalled();
  expect(warn.mock.calls.flat().join()).not.toContain('published');
});
