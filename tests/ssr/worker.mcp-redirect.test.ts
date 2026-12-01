import { describe, expect, it } from 'vitest';

import worker from '../../worker';

// The "connect your AI" page moved from /mcp to /ai. The edge answers the old
// address with a 302, slash or not, and keeps the query string.
const env = { ASSETS: { fetch: async () => new Response('not found', { status: 404 }) } };
const get = (path: string) => worker.fetch(new Request(`https://jawafdehi.org${path}`), env as never);

describe('/mcp', () => {
  it.each([
    ['/mcp', '/ai/'],
    ['/mcp/', '/ai/'],
    ['/mcp?platform=claudeWeb', '/ai/?platform=claudeWeb'],
    ['/mcp/?utm_source=flyer', '/ai/?utm_source=flyer'],
  ])('%s 302s to %s', async (from, to) => {
    const response = await get(from);
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(to);
  });

  it('leaves the MCP server path on the API alone', async () => {
    // Only jawafdehi.org/mcp moves; /mcpx or deeper paths are not this page.
    const response = await get('/mcp/extra');
    expect(response.status).not.toBe(302);
  });
});
