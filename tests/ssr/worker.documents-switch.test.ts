// SPDX-License-Identifier: Hippocratic-3.0
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readerCookie } from '../support/reader-cookie';
import { fetchSettled } from '../support/settled-worker';

const FILE = 'https://s3.jawafdehi.org/1.pdf';
const QUERY = '?material=laws%2F1';
const upstream = vi.fn(async (url: string | Request) =>
  String(url).endsWith('/internal/open-file/') ? Response.json({ url: FILE, etag: 'tag-1', first_page: btoa('+page') }) : new Response('%PDF', { headers: { ETag: '"tag-1"' } }),
);
const counter = vi.fn(() => {
  const within = async () => ({ over: null, retryAfter: 0, fresh: true, left: 4 });
  return { hit: within, open: within, giveBack: async () => {} };
});

/** As a signed-in reader: nobody else gets a file. */
async function ask(documents: string | undefined, address = `/document-preview${QUERY}`, method = 'GET') {
  const env = {
    DOCUMENTS: documents,
    EDGE_SSR_API_SECRET: 'edge',
    VISITOR_LIMITS: 'on',
    TURNSTILE_SITE_KEY: 'test-site-key',
    TURNSTILE_SECRET_KEY: 'test-secret',
    READER_SIGN_IN: 'on',
    VISITOR_LIMIT_SIGNED_IN: '20/100/500',
    VISITOR_DOCUMENTS: '5',
    VISITOR_DOCUMENTS_SIGNED_IN: '20',
    VISITOR_COUNTER: { idFromName: (name: string) => name, get: counter },
    ASSETS: { fetch: async () => new Response('not found', { status: 404 }) },
  };
  const headers = { 'CF-Connecting-IP': '192.0.2.10', Cookie: await readerCookie('test-secret') };
  return fetchSettled(new Request(`https://jawafdehi.org${address}`, { method, headers }), env);
}

/** What the viewer reads as "Documents are closed for the moment". */
async function expectClosed(res: Response, method = 'GET') {
  expect(res.status).toBe(403);
  expect(res.headers.get('X-Visitor-Limit')).toBeNull();
  expect(res.headers.get('Cache-Control')).toContain('no-store');
  if (method !== 'HEAD') expect(await res.text()).toContain('Documents are closed for the moment.');
  expect(upstream).not.toHaveBeenCalled();
  expect(counter).not.toHaveBeenCalled();
}

beforeEach(() => {
  upstream.mockClear();
  counter.mockClear();
  vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined } });
  vi.stubGlobal('fetch', upstream);
});
afterEach(() => void vi.unstubAllGlobals());

describe('the documents switch', () => {
  it.each([undefined, '', 'closed', 'on', 'true', 'OPEN', ' open', 'open '])('is closed for the setting %j', async (setting) => {
    await expectClosed(await ask(setting));
  });

  it.each(['GET', 'HEAD', 'POST', 'OPTIONS'])('is closed for %s', async (method) => {
    await expectClosed(await ask('closed', undefined, method), method);
  });

  it.each([
    `/document-preview/${QUERY}`,
    `/document-preview///${QUERY}`,
    `\\document-preview${QUERY}`,
    `/x/../document-preview${QUERY}`,
    `/%2e/document-preview${QUERY}`,
    `/document-preview${QUERY}&download=1`,
    '/document-preview',
  ])('is closed for %s', async (address) => {
    await expectClosed(await ask('closed', address));
  });

  it.each(['/document%2Dpreview', '/Document-Preview', '//document-preview', '/document-preview/x'])(
    'never fetches the file for %s, open or closed',
    async (path) => {
      for (const setting of ['open', 'closed']) await ask(setting, path + QUERY);
      const fetched = upstream.mock.calls.map(([url]) => (typeof url === 'string' ? url : url.url));
      expect(fetched).not.toContain(FILE);
    },
  );

  it.each([
    ['open', ['4', '20', '1']],
    ['closed', [null, null, null]],
    [undefined, [null, null, null]],
    ['', [null, null, null]],
    ['OPEN', [null, null, null]],
  ])('says how many documents are left only when open (%j)', async (setting, left) => {
    for (const method of ['GET', 'HEAD']) {
      const res = await ask(setting, '/documents-left', method);
      expect(res.status).toBe(200);
      expect(['Left', 'Limit', 'Signed-In'].map((name) => res.headers.get(`X-Documents-${name}`))).toEqual(left);
    }
  });

  it('sends the file when open', async () => {
    const res = await ask('open');
    expect([res.status, await res.text()]).toEqual([200, '%PDF+page']);
  });

  it('has a known value in wrangler.toml', () => {
    const toml = readFileSync(join(__dirname, '../../wrangler.toml'), 'utf8');
    expect(/^DOCUMENTS = "(.*)"$/m.exec(toml)?.[1]).toMatch(/^(open|closed)$/);
  });
});
