// SPDX-License-Identifier: Hippocratic-3.0
import { describe, expect, it } from 'vitest';

import worker from '../../worker';
import { consultationRedirectTarget } from '../../src/lib/nrn-redirect';

// The public consultation moved to nrn.jawafdehi.org. Every old address 301s to the
// same path and query there; moderation under /admin stays on jawafdehi.org.
const env = { ASSETS: { fetch: async () => new Response('asset', { status: 200 }) } };
const send = (path: string, method = 'GET') =>
  worker.fetch(new Request(`https://jawafdehi.org${path}`, { method }), env as never);

const NRN = 'https://nrn.jawafdehi.org';

describe('/consultations → nrn.jawafdehi.org', () => {
  it.each([
    ['/consultations', `${NRN}/consultations`],
    ['/consultations/', `${NRN}/consultations/`],
    ['/consultations/mofa-nrn-amendment-2083/', `${NRN}/consultations/mofa-nrn-amendment-2083/`],
    ['/consultations/mofa-nrn-amendment-2083/issues', `${NRN}/consultations/mofa-nrn-amendment-2083/issues`],
    [
      '/consultations/mofa-nrn-amendment-2083/jawafdehi-analysis/?lang=en&utm_source=viber',
      `${NRN}/consultations/mofa-nrn-amendment-2083/jawafdehi-analysis/?lang=en&utm_source=viber`,
    ],
    ['/consultations/callback?code=x', `${NRN}/consultations/callback?code=x`],
  ])('%s 301s to %s', async (from, to) => {
    const response = await send(from);
    expect(response.status).toBe(301);
    expect(response.headers.get('Location')).toBe(to);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=86400');
  });

  it('redirects HEAD too, so link checkers see the move', async () => {
    const response = await send('/consultations/mofa-nrn-amendment-2083/', 'HEAD');
    expect(response.status).toBe(301);
  });

  it.each(['/admin/consultations', '/admin/consultations/mofa-nrn-amendment-2083/moderation', '/consultationsx', '/case/1'])(
    'leaves %s alone',
    async (path) => {
      // Other redirects (e.g. the trailing slash on /case/1) may still apply;
      // none of them may send the path to nrn.
      const response = await send(path);
      expect(response.headers.get('Location') ?? '').not.toContain('nrn.jawafdehi.org');
    },
  );

  it('drops an empty query string', () => {
    expect(consultationRedirectTarget('/consultations/', '?')).toBe(`${NRN}/consultations/`);
    expect(consultationRedirectTarget('/consultations/', '')).toBe(`${NRN}/consultations/`);
  });
});
