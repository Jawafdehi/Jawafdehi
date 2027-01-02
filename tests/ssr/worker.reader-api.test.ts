// SPDX-License-Identifier: Hippocratic-3.0
// A signed-in reader's answer goes to that reader only: never into the shared page,
// never into a cache, and the sign-in itself never out of its cookie.
import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import worker from '../../worker';
import { readerApiPath } from '../../worker/reader-api';
import { limitPage } from '../../worker/limit-page';
import { readPass, signPass } from '../../worker/visitor-limits';
import en from '../../src/i18n/locales/en.json';
import ne from '../../src/i18n/locales/ne.json';
import { refusalOf } from '../../src/utils/document-preview-url';

const SECRET = 'test-secret';
const TOKEN = 'bearer-that-must-not-leak';
const FULL = { '@id': 'https://jawafdehi.org/material/ag/1', text: { ne: 'whole text' }, 'jawafdehi:access': 'full' };
let env: Record<string, unknown>;
const ENV = { READER_SIGN_IN: 'on', TURNSTILE_SECRET_KEY: SECRET, ASSETS: { fetch: async () => new Response('no', { status: 404 }) } };
const edgePages = vi.fn(async (_request: Request) => new Response('shared page', { headers: { 'Cache-Control': 'public, max-age=300' } }));
const send = (path: string, init: RequestInit = {}) =>
  worker.fetch(new Request(`https://jawafdehi.org${path}`, init), env as never, { exports: { EdgePages: { fetch: edgePages } } } as never);
const cookiesOf = (res: Response) => res.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).filter((cookie) => !cookie.endsWith('='));

let api: ReturnType<typeof vi.fn>;
let apiAnswer: () => Response;
let roles: object;
let sub: string;
let token: string;

beforeEach(() => {
  env = ENV;
  roles = {};
  sub = 'reader-1';
  token = TOKEN;
  edgePages.mockClear();
  apiAnswer = () => Response.json(FULL, { headers: { 'Cache-Control': 'public, max-age=3600', ETag: '"1"', 'Set-Cookie': 'a=b' } });
  api = vi.fn(async (input: string, _init?: RequestInit) => {
    if (input.endsWith('/token')) return Response.json({ access_token: token, expires_in: 3600 });
    if (input.endsWith('/userinfo')) return Response.json({ sub, ...roles });
    return apiAnswer();
  });
  vi.stubGlobal('fetch', api);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function signIn() {
  const start = await send('/sign-in?next=%2Fmaterial%2Fag%2F1');
  const state = new URL(start.headers.get('Location')!).searchParams.get('state');
  return send(`/consultations/callback?code=c&state=${state}`, { headers: { Cookie: cookiesOf(start).join('; ') } });
}
const read = (cookies: string[], path = '/reader-api/materials/ag/1') => send(path, { headers: { Cookie: cookies.join('; ') } });
const apiCalls = () => api.mock.calls.filter(([url]) => String(url).startsWith('https://api.'));

describe("reading a document with the reader's own sign-in", () => {
  it('passes the sign-in to the API, and lets nothing keep the answer', async () => {
    const res = await read(cookiesOf(await signIn()));
    expect(await res.json()).toEqual(FULL);
    expect(apiCalls()).toEqual([[
      'https://api.jawafdehi.org/api/materials/ag/1',
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: `Bearer ${TOKEN}` }) }),
    ]]);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(res.headers.get('Vary')).toBe('Cookie');
    expect([res.headers.get('ETag'), res.headers.get('Set-Cookie')]).toEqual([null, null]);
    expect(edgePages).not.toHaveBeenCalled();
  });

  it('keeps the shared page signed out for a signed-in reader', async () => {
    const res = await send('/material/ag/1', { headers: { Cookie: cookiesOf(await signIn()).join('; '), Authorization: 'Bearer x' } });
    expect(await res.text()).toBe('shared page');
    expect(edgePages).toHaveBeenCalledTimes(1);
    expect([...edgePages.mock.calls[0][0].headers]).toEqual([['accept', 'text/html']]);
    expect(apiCalls()).toEqual([]);
  });

  it('keeps the sign-in out of every readable place', async () => {
    const res = await signIn();
    const set = res.headers.getSetCookie().find((cookie) => cookie.startsWith('__Host-reader-token='))!;
    expect(set).toMatch(/; Max-Age=3600; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
    expect(JSON.stringify([...res.headers])).not.toContain(TOKEN);
    expect(atob(set.split(/[=.;]/)[2].replace(/-/g, '+').replace(/_/g, '/'))).not.toContain(TOKEN);
  });

  it('answers 401 without a sign-in, and never asks the API then', async () => {
    const [pass, own] = cookiesOf(await signIn());
    sub = 'reader-2';
    const [otherPass] = cookiesOf(await signIn());
    const browser = await signPass(SECRET, { level: 'checked', id: 'a'.repeat(32) }, Date.now());
    for (const cookies of [[], [pass], [own], [otherPass, own], [browser, own], [pass, `${own.slice(0, -2)}xx`]]) {
      expect((await read(cookies)).status).toBe(401);
    }
    expect(apiCalls()).toEqual([]);
  });

  it('keeps and uses no sign-in while the setting is off', async () => {
    const cookies = cookiesOf(await signIn());
    env = { ...ENV, READER_SIGN_IN: undefined };
    expect((await read(cookies)).status).toBe(401);
    expect(cookiesOf(await signIn()).join()).not.toContain('reader-token');
  });

  it('is on in the published settings, and the privacy page describes the cookie', () => {
    expect(readFileSync('wrangler.toml', 'utf8')).toContain('READER_SIGN_IN = "on"');
    expect(readFileSync('src/pages/legal/PrivacyEn.tsx', 'utf8')).toContain('we store an encrypted cookie in your browser');
    expect(readFileSync('src/pages/legal/PrivacyNe.tsx', 'utf8')).toContain('एउटा इन्क्रिप्टेड कुकी राख्छौं');
  });

  it('asks for a token the API accepts only while the setting is on', async () => {
    const scope = async () => new URL((await send('/sign-in')).headers.get('Location')!).searchParams.get('scope')!.split(' ');
    const audience = 'urn:zitadel:iam:org:project:id:377760393168159088:aud';
    const on = await scope();
    env = { ...ENV, READER_SIGN_IN: 'off' };
    const off = await scope();
    expect(on).toContain(audience);
    expect(off).toEqual(on.filter((item) => item !== audience));
  });

  it('keeps none for staff, who get their own', async () => {
    roles = {
      'urn:zitadel:iam:org:project:377760393168159088:roles': { admin: {} },
      'urn:zitadel:iam:org:project:377590446026654060:roles': { staff: {} },
    };
    expect(cookiesOf(await signIn()).join()).not.toContain('reader-token');
  });

  it('keeps the role in the pass and the sign-in bound to that pass, with the limits per kind on too', async () => {
    env = { ...ENV, VISITOR_KIND_LIMITS: 'on' };
    // An admin whom the staff client does not let in: the one person who gets both.
    roles = { 'urn:zitadel:iam:org:project:377760393168159088:roles': { admin: {} } };
    const [pass, own] = cookiesOf(await signIn());
    expect(await readPass(SECRET, pass, Date.now())).toMatchObject({ level: 'member', account: 'reader-1', role: 'admin' });
    expect((await read([pass, own])).status).toBe(200);
    sub = 'reader-2';
    const [otherPass, otherOwn] = cookiesOf(await signIn());
    expect((await read([otherPass, own])).status).toBe(401);
    expect((await read([pass, otherOwn])).status).toBe(401);
  });

  it("drops an earlier account's sign-in when the new one does not fit", async () => {
    token = 'x'.repeat(4000);
    const res = await signIn();
    expect(res.headers.getSetCookie().join('\n')).toContain('__Host-reader-token=; Max-Age=0');
    expect((await read(cookiesOf(res))).status).toBe(401);
  });

  describe('asked for a file without a sign-in for the API', () => {
    const PUBLIC = 'urn:zitadel:iam:org:project:377760393168159088:roles';
    const INTERNAL = 'urn:zitadel:iam:org:project:377590446026654060:roles';
    const open = async (cookies: string[]) => {
      const res = await read(cookies, '/document-preview?material=ag%2F1');
      expect(apiCalls()).toEqual([]);
      expect([res.status, res.headers.get('Location')]).toEqual([403, null]);
      const html = await res.text();
      expect(html).not.toContain('misuse of information');
      return [res.headers.get('X-Visitor-Limit'), html.includes('href="/sign-in')];
    };
    const CLOSED = [null, false];
    const SIGN_IN = ['sign-in', true];
    beforeEach(() => void (env = { ...ENV, DOCUMENTS: 'open', VISITOR_LIMITS: 'on', TURNSTILE_SITE_KEY: 'k', EDGE_SSR_API_SECRET: 'edge' }));

    it.each(['off', 'on'])('staff are told that documents are closed, not to sign in again (limits per kind %s)', async (kinds) => {
      env = { ...env, VISITOR_KIND_LIMITS: kinds };
      roles = { [PUBLIC]: { admin: {} }, [INTERNAL]: { staff: {} } };
      const cookies = cookiesOf(await signIn());
      expect(await open(cookies)).toEqual(CLOSED);
      const pass = await readPass(SECRET, cookies[0], Date.now());
      expect([pass?.account, pass?.role, pass?.noToken]).toEqual(['reader-1', kinds === 'on' ? 'admin' : undefined, 'staff']);
    });

    it('a reader whose sign-in does not fit in the cookie is told so, and the viewer says the same', async () => {
      token = 'x'.repeat(4000);
      const cookies = cookiesOf(await signIn());
      expect(await open(cookies)).toEqual(['no-token', false]);
      const res = await read(cookies, '/document-preview?material=ag%2F1');
      expect(refusalOf(res)).toEqual({ why: 'no-token' });
      const html = await res.text();
      for (const { documentPreview } of [en, ne]) {
        expect(html).toContain(documentPreview.noTokenTitle);
        expect(html).toContain(documentPreview.noToken);
      }
      expect(html).toContain('mailto:inquiry@jawafdehi.org');
    });

    it.each(['check', 'documents', 'address', 'stop'] as const)('the limit screen %s still says why there is a limit', async (screen) => {
      const page = limitPage({ screen, siteKey: 'k', signIn: true, retryAfter: null, next: '/' });
      expect(await page.text()).toContain(en.documentPreview.why);
    });

    it('a reader whose sign-in ran out is asked to sign in, and so is one with a pass from before the mark', async () => {
      const cookies = cookiesOf(await signIn());
      expect(cookies.some((cookie) => cookie.startsWith('__Host-reader-token='))).toBe(true);
      expect(await open(cookies.filter((cookie) => !cookie.startsWith('__Host-reader-token=')))).toEqual(SIGN_IN);
      const before = await signPass(SECRET, { level: 'member', id: 'a'.repeat(32), account: 'reader-1' }, Date.now());
      expect(await readPass(SECRET, before, Date.now())).toEqual({ level: 'member', id: 'a'.repeat(32), account: 'reader-1' });
      expect(await open([before])).toEqual(SIGN_IN);
    });

    it('a forged or changed mark counts as no pass', async () => {
      const marked = { level: 'member', id: 'a'.repeat(32), account: 'reader-1', noToken: 'staff' } as const;
      const real = await signPass(SECRET, marked, Date.now());
      expect(await open([real])).toEqual(CLOSED);
      const changed = real.replace(/.(?=\.[0-9a-f]{64}$)/, (digit) => (digit === '0' ? '1' : '0'));
      for (const cookie of [await signPass('another-secret', marked, Date.now()), changed]) {
        expect(await readPass(SECRET, cookie, Date.now())).toBeNull();
        expect(await open([cookie])).toEqual(SIGN_IN);
      }
    });
  });

  it.each([401, 403, 404, 429, 500])('passes on a %i without its body, uncached', async (status) => {
    const cookies = cookiesOf(await signIn());
    apiAnswer = () => new Response('details', { status });
    const res = await read(cookies);
    expect([res.status, await res.text(), res.headers.get('Cache-Control')]).toEqual([status, '', 'private, no-store']);
  });

  it('only reads, and only documents', async () => {
    const cookies = cookiesOf(await signIn());
    expect((await send('/reader-api/materials/ag/1', { method: 'POST', headers: { Cookie: cookies.join('; ') } })).status).toBe(405);
    expect((await read(cookies, '/reader-api/materials/ag/..%2F..%2Fcases')).status).toBe(404);
    expect(apiCalls()).toEqual([]);
    expect(readerApiPath('/reader-api/materials/ag/1/content')).toBe('/materials/ag/1/content');
    expect(readerApiPath('/reader-api/materials/court/special/080-CR-1')).toBe('/materials/court/special/080-CR-1');
    for (const path of ['ag', 'ag/', 'ag//1', 'ag/%2e%2e/1', 'ag/1/original-file', 'ag/1/original-transcript', 'ag/1/file', 'ag/1/search', 'ag/%00', 'ag/%']) {
      expect(readerApiPath(`/reader-api/materials/${path}`), path).toBeNull();
    }
  });
});
