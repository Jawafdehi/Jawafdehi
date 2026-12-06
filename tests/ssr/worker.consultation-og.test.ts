import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

import worker from '../../worker';
import pageCards from '../../src/data/consultation-cards.json';
import { tally } from '../../src/lib/consultations/analysis';
import { toNepaliDigits } from '../../src/utils/name-summary';
import type { ConsultationAnalysis } from '../../src/types/consultation-analysis';

// Consultation pages are client-rendered, never pre-rendered. A crawler never
// runs the app, so before this every shared consultation link unfurled as the
// stripped shell: title "Jawafdehi" and the site banner. The Worker now injects
// the page's own share card (src/data/consultation-cards.json). These pin it.

const INDEX_HTML =
  '<!doctype html><html><head>' +
  '<title>Jawafdehi</title>' +
  '<meta property="og:url" content="https://jawafdehi.org/" />' +
  '<meta property="og:image" content="https://jawafdehi.org/assets/social-preview.png" />' +
  '<meta name="twitter:site" content="@jawafdehi" />' +
  '</head><body></body></html>';

const env = {
  ASSETS: {
    fetch: async (req: Request) =>
      new URL(req.url).pathname === '/'
        ? new Response(INDEX_HTML, { status: 200, headers: { 'content-type': 'text/html' } })
        : new Response('not found', { status: 404 }),
  },
};

beforeEach(() => {
  vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined } });
  // No API call is needed for these pages; fail loudly if one is made.
  vi.stubGlobal('fetch', vi.fn(async () => new Response('unexpected', { status: 500 })));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function get(path: string) {
  const response = await worker.fetch(new Request(`https://jawafdehi.org${path}`), env as never);
  return { status: response.status, html: await response.text() };
}

const SLUG = 'mofa-nrn-amendment-2083';

describe('consultation share cards', () => {
  it('gives the draft page its own title, canonical and card', async () => {
    const { status, html } = await get(`/consultations/${SLUG}/`);
    expect(status).toBe(200);
    expect(html).toContain('<title>NRN विधेयक २०८३ मा राय दिनुहोस् — जवाफदेही</title>');
    expect(html).toContain(
      `<meta property="og:image" content="https://jawafdehi.org/assets/og/consultations/${SLUG}.jpg" />`,
    );
    expect(html).toContain(`<link rel="canonical" href="https://jawafdehi.org/consultations/${SLUG}/" />`);
    expect(html).toContain('<meta property="og:image:width" content="1200" />');
    expect(html).not.toContain('social-preview.png');
    expect(html.match(/<title>/g)).toHaveLength(1);
  });

  it('gives the analysis page the analysis card, with or without a trailing slash', async () => {
    for (const path of [`/consultations/${SLUG}/jawafdehi-analysis/`, `/consultations/${SLUG}/jawafdehi-analysis`]) {
      const { html } = await get(path);
      expect(html).toContain(`/assets/og/consultations/${SLUG}-analysis.jpg`);
      expect(html).toContain('जवाफदेहीको विश्लेषण');
    }
  });

  it('gives the issues page the issues card, with or without a trailing slash', async () => {
    for (const path of [`/consultations/${SLUG}/issues/`, `/consultations/${SLUG}/issues`]) {
      const { html } = await get(path);
      expect(html).toContain(`/assets/og/consultations/${SLUG}-issues.jpg`);
      expect(html).toContain('<title>NRN ले भोगेका ५८ समस्या, ८ विषयमा — जवाफदेही</title>');
      expect(html).not.toContain('social-preview.png');
    }
  });

  it('leaves a consultation without a card to the plain shell', async () => {
    const { status, html } = await get('/consultations/some-other-draft/');
    expect(status).toBe(200);
    expect(html).not.toContain('/assets/og/consultations/');
  });

  it('ships every card image it points at', () => {
    for (const card of pageCards.cards as { share?: unknown; file?: string }[]) {
      if (!card.share) continue;
      expect(() => readFileSync(`public/${card.file}`)).not.toThrow();
    }
  });

  it('keeps the analysis card copy in step with the analysis data', () => {
    // The card's words are baked into an image; if the analysis changes, the card
    // (and render-social-card.mjs) must be re-run.
    const card = (pageCards.cards as { slug: string; title: string[]; sub: string }[]).find(
      (c) => c.slug === `consultation-${SLUG}-analysis`,
    )!;
    const data = JSON.parse(
      readFileSync(`src/data/consultation-analyses/${SLUG}.json`, 'utf8'),
    ) as ConsultationAnalysis;
    const c = tally(data.problems.map((p) => p.outcome));
    const words = card.title.join('') + card.sub;
    for (const n of [data.problems.length, c.solved, c.partial, c.untouched, c.worse]) {
      expect(words).toContain(toNepaliDigits(n));
    }
  });

  it('keeps the issues card copy in step with the analysis data', () => {
    // The problem and topic counts are baked into the image: re-render it if they change.
    const card = (pageCards.cards as { slug: string; title: string[] }[]).find(
      (c) => c.slug === `consultation-${SLUG}-issues`,
    )!;
    const data = JSON.parse(
      readFileSync(`src/data/consultation-analyses/${SLUG}.json`, 'utf8'),
    ) as ConsultationAnalysis;
    const words = card.title.join('');
    expect(words).toContain(`${toNepaliDigits(data.problems.length)} समस्या`);
    expect(words).toContain(`${toNepaliDigits(data.categories.length)} विषयमा`);
  });
});
