// SPDX-License-Identifier: Hippocratic-3.0
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import worker, { EdgePages } from '../../worker';
// The module instance worker.ts imports as './worker/edge-bundle' (aliased in
// vitest.config.ts), so spying on it drives the Worker's renders.
import { bundle } from '../support/edge-bundle-stub';
import { pageTags } from '../../worker/edge-cache';

// Case hubs (/browse/…) through the Worker: rendered at the edge under one
// canonical URL, a 404 for an unknown hub, and the shell as an uncached 503
// when a render fails.

const SHELL = '<!doctype html><html><head><title>Jawafdehi</title><link rel="canonical" href="https://jawafdehi.org/"></head><body>shell</body></html>';

function makeEnv() {
  return {
    ASSETS: {
      fetch: async (req: Request) =>
        new URL(req.url).pathname === '/'
          ? new Response(SHELL, { status: 200, headers: { 'content-type': 'text/html' } })
          : new Response('not found', { status: 404 }),
    },
  };
}

function makeCtx(env: ReturnType<typeof makeEnv>) {
  const edgePages = new (EdgePages as unknown as new (ctx: unknown, env: unknown) => EdgePages)({ cache: {} }, env);
  const fetch = vi.fn((request: Request) => edgePages.fetch(request));
  return { ctx: { exports: { EdgePages: { fetch } } }, fetch };
}

function hubRender(html = '<main><a href="/case/ram-survey-case-1/">Ram</a></main>', failed: { reason: string; status?: number }[] = []) {
  return {
    html,
    helmetContext: { helmet: { title: { toString: () => '<title>नापी कार्यालयसँग जोडिएका मुद्दा | Jawafdehi</title>' } } },
    dehydratedState: { queries: [] },
    prefetch: { fulfilled: failed.length ? [] : [['browse-hub-list']], failed },
  };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('case hubs at the edge', () => {
  it('renders a hub under its canonical URL, dropping every query parameter but page', async () => {
    const render = vi.spyOn(bundle, 'render').mockResolvedValue(hubRender() as never);
    const env = makeEnv();
    const { ctx, fetch } = makeCtx(env);

    const res = await worker.fetch(
      new Request('https://jawafdehi.org/browse/office/survey/?utm_source=fb&page=2'),
      env,
      ctx,
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="/case/ram-survey-case-1/"');
    expect(res.headers.get('X-Edge-SSR')).toBe('render');
    expect(res.headers.get('Cache-Tag')).toBeNull();
    expect((fetch.mock.calls[0][0] as Request).url).toBe('https://jawafdehi.org/browse/office/survey/?page=2');
    expect(render.mock.calls[0][0]).toBe('/browse/office/survey/?page=2');
  });

  it('caches a rendered hub with the listings', async () => {
    vi.spyOn(bundle, 'render').mockResolvedValue(hubRender() as never);
    const edgePages = new (EdgePages as unknown as new (ctx: unknown, env: unknown) => EdgePages)({ cache: {} }, makeEnv());
    const res = await edgePages.fetch(new Request('https://jawafdehi.org/browse/charge/bribery/'));
    // And with the case it links to: hiding that case purges this page.
    expect(res.headers.get('Cache-Tag')).toBe(['listing', ...(await pageTags('case', ['ram-survey-case-1']))].join(','));
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toContain('max-age=21600');
  });

  it('301s a slashless hub to its slashed canonical', async () => {
    const env = makeEnv();
    const res = await worker.fetch(new Request('https://jawafdehi.org/browse/district/kathmandu'), env, makeCtx(env).ctx);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('/browse/district/kathmandu/');
  });

  it.each(['/browse/office/school/', '/browse/charge/kathmandu/', '/browse/district/atlantis/'])(
    'answers an unknown hub %s with a 404, without rendering',
    async (path) => {
      const render = vi.spyOn(bundle, 'render');
      const env = makeEnv();
      const res = await worker.fetch(new Request(`https://jawafdehi.org${path}`), env, makeCtx(env).ctx);
      expect(res.status).toBe(404);
      expect(render).not.toHaveBeenCalled();
    },
  );

  it('answers a hub the API has too few cases for with a 404', async () => {
    vi.spyOn(bundle, 'render').mockResolvedValue(
      hubRender('', [{ reason: 'no hub', status: 404 }]) as never,
    );
    const env = makeEnv();
    const res = await worker.fetch(new Request('https://jawafdehi.org/browse/charge/witness-tampering/'), env, makeCtx(env).ctx);
    expect(res.status).toBe(404);
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  it.each([
    ['/browse/office/survey/', '<main><p>Loading…</p></main><footer><a href="/browse/">x</a></footer>'],
    ['/browse/', '<main></main><footer><a href="/browse/">x</a></footer>'],
  ])('serves the shell as an uncached 503 when %s renders none of its links', async (path, html) => {
    vi.spyOn(bundle, 'render').mockResolvedValue(hubRender(html) as never);
    const env = makeEnv();
    const res = await worker.fetch(new Request(`https://jawafdehi.org${path}`), env, makeCtx(env).ctx);
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    // The shell must not claim to be the homepage.
    expect(await res.text()).not.toContain('rel="canonical"');
  });
});
