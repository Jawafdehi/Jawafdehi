// SPDX-License-Identifier: Hippocratic-3.0
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import worker, { EdgePages } from '../../worker';
// The module instance worker.ts imports as './worker/edge-bundle' (aliased in
// vitest.config.ts), so spying on it drives the Worker's renders.
import { bundle } from '../support/edge-bundle-stub';

// The homepage through the Worker. It is pre-rendered to dist/index.html at
// build time, and the assets binding used to serve that file for every request
// to / until the next deploy (cards as old as the build). Now / is rendered by
// EdgePages with a 5-minute edge TTL, and the pre-rendered file is the fallback.

const PRERENDERED_HOME = '<!doctype html><html><head><title>जवाफदेही (build)</title></head><body>prerendered</body></html>';

function makeEnv(extra: Record<string, string> = {}) {
  const assets = vi.fn(async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path === '/') {
      return new Response(PRERENDERED_HOME, {
        status: 200,
        headers: { 'content-type': 'text/html', 'cache-control': 'public, max-age=0, must-revalidate' },
      });
    }
    return new Response('not found', { status: 404 });
  });
  return { ASSETS: { fetch: assets }, ...extra };
}

function makeCtx(env: ReturnType<typeof makeEnv>) {
  const inner = { cache: { purge: vi.fn() } };
  const edgePages = new (EdgePages as unknown as new (ctx: unknown, env: unknown) => EdgePages)(inner, env);
  const fetch = vi.fn((request: Request) => edgePages.fetch(request));
  return { ctx: { exports: { EdgePages: { fetch } } }, fetch, edgePages };
}

function homeRender(overrides: Record<string, unknown> = {}) {
  return {
    html: '<main><h1>जवाफदेही</h1><a href="/case/namuna-cooperative-fraud/">Namuna</a></main>',
    helmetContext: { helmet: { title: { toString: () => '<title>जवाफदेही | Jawafdehi Initiative</title>' } } },
    dehydratedState: { queries: [] },
    prefetch: { fulfilled: [['statistics'], ['featured-cases'], ['blog-posts']], failed: [] },
    ...overrides,
  };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the homepage at the edge', () => {
  it('hands / to EdgePages and serves the render with security headers and no internal headers', async () => {
    const render = vi.spyOn(bundle, 'render').mockResolvedValue(homeRender() as never);
    const env = makeEnv();
    const { ctx, fetch } = makeCtx(env);

    const res = await worker.fetch(new Request('https://jawafdehi.org/'), env as never, ctx as never);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledWith('/', undefined, { edge: true });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<h1>जवाफदेही</h1>');
    expect(res.headers.get('X-Edge-SSR')).toBe('render');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    for (const name of ['Cache-Tag', 'Cloudflare-CDN-Cache-Control', 'X-Edge-SSR-Reason']) {
      expect(res.headers.get(name), name).toBeNull();
    }
    // The pre-rendered file is not consulted when the render succeeds.
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('forwards one inner request for / whatever the query string or incoming headers', async () => {
    vi.spyOn(bundle, 'render').mockResolvedValue(homeRender() as never);
    const env = makeEnv();
    const { ctx, fetch } = makeCtx(env);

    await worker.fetch(
      new Request('https://jawafdehi.org/?utm_source=x&fbclid=abc', {
        headers: { Cookie: 'session=1', Authorization: 'Bearer t' },
      }),
      env as never,
      ctx as never,
    );

    const inner: Request = fetch.mock.calls[0][0];
    expect(inner.url).toBe('https://jawafdehi.org/');
    expect(inner.method).toBe('GET');
    expect(inner.headers.get('Cookie')).toBeNull();
    expect(inner.headers.get('Authorization')).toBeNull();
    expect(inner.headers.get('Accept')).toBe('text/html');
  });

  it('caches the render at the edge for five minutes under the home tag', async () => {
    vi.spyOn(bundle, 'render').mockResolvedValue(homeRender() as never);
    const env = makeEnv();
    const { edgePages } = makeCtx(env);

    const res = await edgePages.fetch(new Request('https://jawafdehi.org/'));

    expect(res.status).toBe(200);
    const cdn = res.headers.get('Cloudflare-CDN-Cache-Control') ?? '';
    expect(cdn).toBe('max-age=300, stale-while-revalidate=3600, stale-if-error=604800');
    expect(cdn).not.toMatch(/s-maxage|must-revalidate/);
    expect(res.headers.get('Cache-Tag')).toBe('home');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(res.headers.get('X-Edge-SSR')).toBe('render');
  });

  it.each([
    ['the render throws', () => Promise.reject(new Error('API down'))],
    ['a home query fails', () => Promise.resolve(homeRender({ prefetch: { fulfilled: [], failed: [{ reason: 'boom', status: 502 }] } }))],
    ['a home query answers 404', () => Promise.resolve(homeRender({ prefetch: { fulfilled: [['statistics']], failed: [{ reason: 'nf', status: 404 }] } }))],
    ['nothing was prefetched', () => Promise.resolve(homeRender({ prefetch: { fulfilled: [], failed: [] } }))],
    ['the page has no title', () => Promise.resolve(homeRender({ helmetContext: { helmet: { title: { toString: () => '<title></title>' } } } }))],
  ])('falls back to the pre-rendered page, uncached, when %s', async (_, impl) => {
    vi.spyOn(bundle, 'render').mockImplementation(impl as never);
    const env = makeEnv();
    const { ctx, edgePages } = makeCtx(env);

    // EdgePages itself never answers 200 for a failed render: it must not
    // overwrite the cached good copy.
    const inner = await edgePages.fetch(new Request('https://jawafdehi.org/'));
    expect(inner.status).toBeGreaterThanOrEqual(500);
    expect(inner.headers.get('Cache-Control')).toBe('no-store');

    const res = await worker.fetch(new Request('https://jawafdehi.org/'), env as never, ctx as never);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('prerendered');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Edge-SSR')).toBe('error');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('X-Edge-SSR-Reason')).toBeNull();
  });

  it('marks a timed-out render as such on the fallback', async () => {
    vi.spyOn(bundle, 'render').mockImplementation(() => new Promise(() => {}));
    const env = makeEnv({ EDGE_SSR_DEADLINE_MS: '5' });
    const { ctx } = makeCtx(env);

    const res = await worker.fetch(new Request('https://jawafdehi.org/'), env as never, ctx as never);

    expect(res.status).toBe(200);
    expect(res.headers.get('X-Edge-SSR')).toBe('timeout');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('falls back when the EdgePages call itself throws', async () => {
    const env = makeEnv();
    const ctx = { exports: { EdgePages: { fetch: vi.fn().mockRejectedValue(new Error('binding gone')) } } };

    const res = await worker.fetch(new Request('https://jawafdehi.org/'), env as never, ctx as never);

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('prerendered');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Edge-SSR')).toBe('error');
  });

  it('serves the pre-rendered page untouched when edge SSR is off', async () => {
    const render = vi.spyOn(bundle, 'render');
    const env = makeEnv({ EDGE_SSR: 'off' });
    const { ctx, fetch } = makeCtx(env);

    const res = await worker.fetch(new Request('https://jawafdehi.org/'), env as never, ctx as never);

    expect(fetch).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
    expect(await res.text()).toContain('prerendered');
    expect(res.headers.get('X-Edge-SSR')).toBeNull();
  });

  it('leaves other paths alone', async () => {
    const render = vi.spyOn(bundle, 'render');
    const env = makeEnv();
    const { ctx, fetch } = makeCtx(env);

    await worker.fetch(new Request('https://jawafdehi.org/about'), env as never, ctx as never);

    expect(fetch).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });

  it('does not render for a POST to /', async () => {
    const render = vi.spyOn(bundle, 'render');
    const env = makeEnv();
    const { ctx, fetch } = makeCtx(env);

    await worker.fetch(new Request('https://jawafdehi.org/', { method: 'POST' }), env as never, ctx as never);

    expect(fetch).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });
});

// /new-cases/ is served exactly like the homepage (SEO action 1): its weekly
// list used to be fetched in the browser, so its HTML linked to no case.
describe('/new-cases/ at the edge', () => {
  it('renders /new-cases/ through EdgePages with the five-minute TTL', async () => {
    const render = vi.spyOn(bundle, 'render').mockResolvedValue(homeRender() as never);
    const env = makeEnv();
    const { ctx, fetch } = makeCtx(env);

    const res = await worker.fetch(new Request('https://jawafdehi.org/new-cases/?utm_source=x'), env as never, ctx as never);

    expect((fetch.mock.calls[0][0] as Request).url).toBe('https://jawafdehi.org/new-cases/');
    expect(render).toHaveBeenCalledWith('/new-cases/', undefined, { edge: true });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="/case/namuna-cooperative-fraud/"');
    const inner = await makeCtx(env).edgePages.fetch(new Request('https://jawafdehi.org/new-cases/'));
    expect(inner.headers.get('Cloudflare-CDN-Cache-Control')).toBe('max-age=300, stale-while-revalidate=3600, stale-if-error=604800');
  });

  it('falls back to the pre-rendered shell when the render fails', async () => {
    vi.spyOn(bundle, 'render').mockRejectedValue(new Error('API down'));
    const env = makeEnv();
    env.ASSETS.fetch.mockImplementation(async () => new Response('<html>new-cases shell</html>', { status: 200 }));
    const { ctx } = makeCtx(env);

    const res = await worker.fetch(new Request('https://jawafdehi.org/new-cases/'), env as never, ctx as never);

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('new-cases shell');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });
});

// /lists/water/ is built from a data file and rendered at the edge like the
// homepage; it prefetches nothing, and that is not a failure for it.
describe('/lists/water/ at the edge', () => {
  it('renders /lists/water/ through EdgePages even with no prefetched data', async () => {
    const render = vi
      .spyOn(bundle, 'render')
      .mockResolvedValue(homeRender({ prefetch: { fulfilled: [], failed: [] } }) as never);
    const env = makeEnv();
    const { ctx } = makeCtx(env);

    const res = await worker.fetch(new Request('https://jawafdehi.org/lists/water/'), env as never, ctx as never);

    expect(render).toHaveBeenCalledWith('/lists/water/', undefined, { edge: true });
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Edge-SSR')).toBe('render');
  });

  it('301s the slashless /lists/water to the canonical slashed URL', async () => {
    const env = makeEnv();
    const { ctx } = makeCtx(env);
    const res = await worker.fetch(new Request('https://jawafdehi.org/lists/water'), env as never, ctx as never);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('/lists/water/');
  });
});

// The white paper at /lists/evidence-for-lawmaking/ is rendered the same way.
describe('/lists/evidence-for-lawmaking/ at the edge', () => {
  it('renders it through EdgePages even with no prefetched data', async () => {
    const render = vi
      .spyOn(bundle, 'render')
      .mockResolvedValue(homeRender({ prefetch: { fulfilled: [], failed: [] } }) as never);
    const env = makeEnv();
    const { ctx } = makeCtx(env);

    const res = await worker.fetch(new Request('https://jawafdehi.org/lists/evidence-for-lawmaking/'), env as never, ctx as never);

    expect(render).toHaveBeenCalledWith('/lists/evidence-for-lawmaking/', undefined, { edge: true });
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Edge-SSR')).toBe('render');
  });

  it('301s the slashless form to the canonical slashed URL', async () => {
    const env = makeEnv();
    const { ctx } = makeCtx(env);
    const res = await worker.fetch(new Request('https://jawafdehi.org/lists/evidence-for-lawmaking'), env as never, ctx as never);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('/lists/evidence-for-lawmaking/');
  });
});
