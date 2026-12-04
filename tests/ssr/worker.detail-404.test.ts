import { describe, it, expect, vi, afterEach } from 'vitest';

import worker from '../../worker';

// A detail path (/case/<slug>, /updates/<slug>) is a real SPA route, so the
// route table alone cannot tell a live record from a renamed slug. The worker
// asks the API. A positive "does not exist" becomes a 404; a backend that does
// not answer must NOT — deindexing a live case over a slow API would be worse
// than the soft 404 this replaces.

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

function stubApi(handler: (url: string) => Response | Promise<Response>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      return handler(url);
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('detail routes that the API says do not exist', () => {
  it('404s a case slug the API reports as missing', async () => {
    stubApi(() => new Response(JSON.stringify({ detail: 'Not found.' }), { status: 404 }));

    const res = await worker.fetch(new Request('https://jawafdehi.org/case/renamed-away/'), makeEnv());

    expect(res.status).toBe(404);
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    // Still the SPA shell, so React Router renders the styled NotFound page.
    expect(await res.text()).toContain('<!doctype html>');
  });

  it('410s a withdrawn case: the API answers its JSON 410', async () => {
    stubApi(
      () =>
        new Response(
          JSON.stringify({ detail: 'This case has been withdrawn from the archive.', code: 'case_withdrawn' }),
          { status: 410, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    const res = await worker.fetch(new Request('https://jawafdehi.org/case/withdrawn-case/'), makeEnv());

    expect(res.status).toBe(410);
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.text()).toContain('<!doctype html>');
  });

  it('does not take a non-JSON 410 as an answer about the case', async () => {
    stubApi(() => new Response('<h1>Gone</h1>', { status: 410, headers: { 'Content-Type': 'text/html' } }));

    const res = await worker.fetch(new Request('https://jawafdehi.org/case/some-case/'), makeEnv());

    expect(res.status).not.toBe(410);
    expect(res.status).not.toBe(404);
  });

  it('404s an article slug the CMS answers with an empty list', async () => {
    stubApi(() => new Response(JSON.stringify({ items: [] }), { status: 200 }));

    const res = await worker.fetch(new Request('https://jawafdehi.org/updates/no-such-post'), makeEnv());

    expect(res.status).toBe(404);
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  // /updates/preview is a route in its own right — the Wagtail headless preview
  // target — not an article slug. Matching it with a regex for /updates/:slug
  // sent it to the CMS, which has no article called "preview", so the editor
  // previewing a draft got a 404 with noindex and no-store on it.
  it('does not treat the Wagtail preview target as a missing article', async () => {
    stubApi(() => new Response(JSON.stringify({ items: [] }), { status: 200 }));

    const res = await worker.fetch(new Request('https://jawafdehi.org/updates/preview'), makeEnv());

    // noindex here is the preview route's own policy (an unsaved draft), not the
    // 404 branch — that one sends a bare "noindex" plus Cache-Control: no-store.
    expect({
      status: res.status,
      robots: res.headers.get('X-Robots-Tag'),
      cacheControl: res.headers.get('Cache-Control'),
    }).toEqual({
      status: 200,
      robots: 'noindex, nofollow',
      cacheControl: null,
    });
  });

  // Never a 404: that would remove the URL from the index over a backend blip.
  // Not a 200 either: the only body left is the pre-rendered homepage, whose
  // canonical=/ would call the case a duplicate of the home page. A 503 is
  // temporary to a crawler and still renders the SPA for a reader.
  it('answers a temporary 503, never a 404, when the API does not answer at all', async () => {
    stubApi(() => {
      throw new Error('connection reset');
    });

    const res = await worker.fetch(new Request('https://jawafdehi.org/case/some-live-case/'), makeEnv());

    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe('120');
  });

  it('answers a temporary 503, never a 404, when the API errors with a 500', async () => {
    stubApi(() => new Response('upstream exploded', { status: 500 }));

    const res = await worker.fetch(new Request('https://jawafdehi.org/case/some-live-case/'), makeEnv());

    expect(res.status).toBe(503);
  });
});
