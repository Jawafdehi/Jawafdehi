import { describe, expect, it } from 'vitest';

import worker from '../../worker';

// /ai's demo videos: the youtube-nocookie player must be framable, and the
// i.ytimg.com posters loadable, under the site CSP.
const env = { ASSETS: { fetch: async () => new Response('not found', { status: 404 }) } };

describe('CSP for the /ai demo videos', () => {
  it('allows the youtube-nocookie frame and i.ytimg.com posters', async () => {
    const response = await worker.fetch(new Request('https://jawafdehi.org/information'), env as never);
    const csp = response.headers.get('Content-Security-Policy') ?? '';
    const directive = (name: string) => csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? '';
    expect(directive('frame-src').split(/\s+/)).toContain('https://www.youtube-nocookie.com');
    expect(directive('frame-src').split(/\s+/)).not.toContain('https://www.youtube.com');
    expect(directive('img-src').split(/\s+/)).toContain('https:');
  });
});
