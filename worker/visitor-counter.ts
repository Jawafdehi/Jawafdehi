// SPDX-License-Identifier: Hippocratic-3.0
// The page counter: one Durable Object per visitor (an address,
// a browser or an account; see count() in visitor-limits.ts). Deployed as its own
// small Worker (wrangler.visitor-counter.toml), because Cloudflare gives no
// preview URL to a Worker that contains a Durable Object, and every PR on the
// site relies on its preview.
import { DurableObject } from 'cloudflare:workers';

import { DAY_MS, decide, type FileVerdict, type Limits, type Verdict } from './visitor-limits';

/** Nepal is UTC+5:45. */
const NEPAL_OFFSET_MS = 20_700_000;
const HOUR_MS = 3_600_000;

export class VisitorCounter extends DurableObject {
  /** Synchronous from read to write, so two requests can never both take the last page. `record` false only asks. */
  hit(limits: Limits, record: boolean): Verdict {
    const { kv } = this.ctx.storage;
    const now = Date.now();
    const times = (kv.get<number[]>('times') ?? []).filter((time) => time > now - DAY_MS);
    const verdict = decide(times, now, limits);
    // Refused pages are not counted, so a refusal costs no write.
    // ponytail: one row holding every time of the day; fine to ~100,000 a day (2 MB per value).
    if (record && !verdict.over) {
      if (!times.length) this.ctx.storage.setAlarm(now + DAY_MS);
      kv.put('times', [...times, now]);
    }
    return verdict;
  }

  /** One document. The same one is free for the rest of the Nepali day. */
  open(code: string, limit: number, record: boolean): FileVerdict {
    const { kv } = this.ctx.storage;
    const now = Date.now();
    const day = Math.floor((now + NEPAL_OFFSET_MS) / DAY_MS);
    const midnight = (day + 1) * DAY_MS - NEPAL_OFFSET_MS;
    const saved = kv.get<{ day: number; codes: string[] }>('files');
    const codes = saved?.day === day ? saved.codes : [];
    const left = Math.max(0, limit - codes.length);
    if (codes.includes(code)) return { over: null, retryAfter: 0, fresh: false, left };
    if (!left) return { over: 'day', retryAfter: Math.ceil((midnight - now) / 1000), fresh: false, left };
    if (!record) return { over: null, retryAfter: 0, fresh: true, left };
    kv.put('files', { day, codes: [...codes, code] });
    this.ctx.storage.setAlarm(midnight);
    return { over: null, retryAfter: 0, fresh: true, left: left - 1 };
  }

  /** The file could not be sent after all. */
  giveBack(code: string): void {
    const { kv } = this.ctx.storage;
    const saved = kv.get<{ day: number; codes: string[] }>('files');
    if (saved) kv.put('files', { ...saved, codes: saved.codes.filter((other) => other !== code) });
  }

  /**
   * One record. The same one is free for the rest of the Nepali day. `hour` is any 60
   * minutes; 0 = no limit an hour.
   */
  read(code: string, limits: { hour: number; day: number }, record: boolean): Verdict & { fresh: boolean } {
    const now = Date.now();
    const midnight = (Math.floor((now + NEPAL_OFFSET_MS) / DAY_MS) + 1) * DAY_MS - NEPAL_OFFSET_MS;
    const isToday = (time: number) => time >= midnight - DAY_MS;
    const kept = this.reads().filter(([, time]) => isToday(time) || time > now - HOUR_MS);
    const today = kept.filter(([, time]) => isToday(time));
    if (today.some(([other]) => other === code)) return { over: null, retryAfter: 0, fresh: false };
    if (today.length >= limits.day) return { over: 'day', retryAfter: Math.ceil((midnight - now) / 1000), fresh: false };
    const nth = limits.hour ? kept[kept.length - limits.hour]?.[1] : undefined;
    if (nth !== undefined && nth > now - HOUR_MS) {
      return { over: 'hour', retryAfter: Math.ceil((nth + HOUR_MS - now) / 1000), fresh: false };
    }
    if (record) {
      // ponytail: one row, rewritten each time; about 1 MB at 30,000 records a day.
      this.ctx.storage.kv.put('reads', [...kept, [code, now]]);
      this.ctx.storage.setAlarm(midnight + HOUR_MS);
    }
    return { over: null, retryAfter: 0, fresh: true };
  }

  /** The page could not be shown after all. */
  unread(code: string): void {
    this.ctx.storage.kv.put('reads', this.reads().filter(([other]) => other !== code));
  }

  private reads(): Array<[code: string, time: number]> {
    return this.ctx.storage.kv.get<Array<[string, number]>>('reads') ?? [];
  }

  /** Forget the visitor a day after its last page, and files at midnight. */
  async alarm(): Promise<void> {
    const last = this.ctx.storage.kv.get<number[]>('times')?.at(-1) ?? 0;
    if (last > Date.now() - DAY_MS) await this.ctx.storage.setAlarm(last + DAY_MS);
    else await this.ctx.storage.deleteAll();
  }
}

// Reached only through the site Worker's binding; it has no public address.
export default { fetch: () => new Response('Not Found', { status: 404 }) };
