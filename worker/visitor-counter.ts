// SPDX-License-Identifier: Hippocratic-3.0
// The page counter: one Durable Object per visitor (an address,
// a checked browser or an account; see count() in visitor-limits.ts). Deployed as its own
// small Worker (wrangler.visitor-counter.toml), because Cloudflare gives no
// preview URL to a Worker that contains a Durable Object, and every PR on the
// site relies on its preview.
import { DurableObject } from 'cloudflare:workers';

import { DAY_MS, decide, type Limits, type Verdict } from './visitor-limits';

export class VisitorCounter extends DurableObject {
  /** Synchronous from read to write, so two requests can never both take the last page. */
  hit(limits: Limits): Verdict {
    const { kv } = this.ctx.storage;
    const now = Date.now();
    const times = (kv.get<number[]>('times') ?? []).filter((time) => time > now - DAY_MS);
    const verdict = decide(times, now, limits);
    // Refused pages are not counted, so a refusal costs no write.
    // ponytail: one row holding every time of the day; fine to ~100,000 a day (2 MB per value).
    if (!verdict.over) {
      if (!times.length) this.ctx.storage.setAlarm(now + DAY_MS);
      kv.put('times', [...times, now]);
    }
    return verdict;
  }

  /** Forget the visitor a day after its last page. */
  async alarm(): Promise<void> {
    const last = this.ctx.storage.kv.get<number[]>('times')?.at(-1) ?? 0;
    if (last > Date.now() - DAY_MS) await this.ctx.storage.setAlarm(last + DAY_MS);
    else await this.ctx.storage.deleteAll();
  }
}

// Reached only through the site Worker's binding; it has no public address.
export default { fetch: () => new Response('Not Found', { status: 404 }) };
