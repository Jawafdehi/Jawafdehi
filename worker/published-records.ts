// SPDX-License-Identifier: Hippocratic-3.0
// The documents, court cases, people and organisations named in a published case.
// They do not count towards a visitor's limits (worker/visitor-limits.ts). The API
// sends them as short codes: the first 16 hex digits of sha256("<kind>/<tail>"), the
// hash of the page's Cache-Tag (worker/edge-cache.ts).

import { pageTag, type EdgeKind } from './edge-cache';
import { API_ORIGIN } from './sitemap';

const TIMEOUT_MS = 2000;
const KEEP_MS = 10 * 60_000;
const RETRY_MS = 60_000;
const KINDS = ['material', 'courtcase', 'entity'] as const;

// ponytail: per isolate, so each one asks the API every ten minutes. Move it to the
// Cache API if that becomes too many calls.
let list: ReadonlySet<string> | null = null;
let askAgainAt = 0;

/** For tests. */
export function forgetPublishedRecords(): void {
  list = null;
  askAgainAt = 0;
}

export interface PublishedRecords {
  has(kind: EdgeKind, tail: string): Promise<boolean>;
}

/** Null while the list has never loaded. A failed refresh keeps the last one. */
export async function publishedRecords(env: { EDGE_SSR_API_SECRET?: string }): Promise<PublishedRecords | null> {
  if (Date.now() >= askAgainAt) {
    // Set first: other requests go on with what there is. They cannot share this
    // one's promise, because a Worker's requests may not wait for each other's calls.
    askAgainAt = Date.now() + RETRY_MS;
    try {
      const secret = env.EDGE_SSR_API_SECRET?.trim();
      if (!secret) throw new Error('no secret configured');
      const res = await fetch(`${API_ORIGIN}/api/internal/published-records/`, {
        headers: { Accept: 'application/json', 'X-Jawafdehi-Edge-Secret': secret },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`API answered ${res.status}`);
      const { records } = (await res.json()) as { records?: Record<string, unknown> };
      const codes = KINDS.flatMap((kind) => {
        const part = records?.[kind];
        if (!Array.isArray(part)) throw new Error(`no list of ${kind}`);
        return part.map((code) => `${kind}:${code}`);
      });
      // Published cases always name some: an empty list is a fault, not an answer.
      if (!codes.length) throw new Error('an empty list');
      list = new Set(codes);
      askAgainAt = Date.now() + KEEP_MS;
    } catch (err) {
      console.warn('[visitor-limits] no list of published records', String((err as Error)?.message ?? err));
    }
  }
  const known = list;
  return known && { has: async (kind, tail) => known.has((await pageTag(kind, tail)).slice(0, kind.length + 17)) };
}
