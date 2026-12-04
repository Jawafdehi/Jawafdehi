import { describe, it, expect, vi, afterEach } from 'vitest';

import worker from '../../worker';
import { WORKER_OWNED_PATHS, isKnownRoute } from '../../src/data/route-patterns';

// The Worker answers a handful of paths itself, before the SPA fallback. None
// of them is an App.tsx route, so if a dispatch stops matching there is nothing
// to render — the request falls through to the shell. Once the shell answered
// 200 for any known route, a missed dispatch became invisible: /api/latest-videos/
// returned the site's HTML at 200 where the caller expected JSON. These pin the
// trailing-slash form of every worker-owned path so that cannot come back.

const INDEX_HTML =
  '<!doctype html><html><head><title>Jawafdehi</title></head><body></body></html>';

function makeEnv() {
  return {
    ASSETS: {
      fetch: async (req: Request) => {
        if (new URL(req.url).pathname === '/') {
          return new Response(INDEX_HTML, { status: 200, headers: { 'content-type': 'text/html' } });
        }
        return new Response('not found', { status: 404 });
      },
    },
  };
}

// handleLatestVideos reaches for the Workers runtime cache, which vitest's
// environment does not provide. Always-miss, discard-on-put.
function stubRuntime() {
  vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined } });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('<feed/>', { status: 200, headers: { 'content-type': 'application/xml' } })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('worker-owned endpoints', () => {
  it.each(WORKER_OWNED_PATHS.flatMap((path) => [path, `${path}/`]))(
    'answers %s itself instead of falling through to the SPA shell',
    async (path) => {
      stubRuntime();

      const res = await worker.fetch(new Request(`https://jawafdehi.org${path}`), makeEnv());

      expect(await res.text()).not.toContain('<!doctype html>');
    },
  );

  it('serves the YouTube feed for the trailing-slash form', async () => {
    stubRuntime();

    const res = await worker.fetch(new Request('https://jawafdehi.org/api/latest-videos/'), makeEnv());

    expect(res.headers.get('content-type')).toContain('application/json');
  });

  it.each(['/materials/nrna', '/materials/nrna/'])('opens the folder browser for %s', async (path) => {
    const res = await worker.fetch(new Request(`https://jawafdehi.org${path}`), makeEnv());

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/materials/?path=nrna#archive');
  });

  it('301s the trailing-slash /weekly alias', async () => {
    const res = await worker.fetch(new Request('https://jawafdehi.org/weekly/'), makeEnv());

    expect({ status: res.status, location: res.headers.get('Location') }).toEqual({
      status: 301,
      location: '/saptahik',
    });
  });

  // Research moved to research.jawafdehi.org and the in-app page was removed:
  // the section's old addresses 301 there, in one hop, query string carried.
  it.each([
    '/research',
    '/research/',
    '/research/corruption-accountability',
    '/research/corruption-accountability/',
  ])('301s %s to research.jawafdehi.org', async (path) => {
    const res = await worker.fetch(new Request(`https://jawafdehi.org${path}`), makeEnv());

    expect({ status: res.status, location: res.headers.get('Location') }).toEqual({
      status: 301,
      location: 'https://research.jawafdehi.org/',
    });
  });

  it('carries the query string through the research redirect', async () => {
    const res = await worker.fetch(
      new Request('https://jawafdehi.org/research?utm_source=reel'),
      makeEnv(),
    );

    expect(res.headers.get('Location')).toBe('https://research.jawafdehi.org/?utm_source=reel');
  });

  // Listing them as SPA routes is what hid the bug: the shell answered 200, so
  // a path the Worker never actually handled looked healthy.
  it.each(WORKER_OWNED_PATHS)('does not classify %s as an SPA route', (path) => {
    expect(isKnownRoute(path)).toBe(false);
  });
});
