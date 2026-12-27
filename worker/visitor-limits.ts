// SPDX-License-Identifier: Hippocratic-3.0
// Per-visitor limits on record pages, plus a human check (Cloudflare Turnstile).
//
// On 22 Dec 2026 three rented computers posing as desktop Chrome copied 24,330
// pages. The API limits each address, but the Worker calls it with its own
// allowance, so the website had no limit at all.
//
// The count lives in a Durable Object per address (worker/visitor-counter.ts).
// Everything here fails OPEN: a broken counter must never take the site down.

import { escapeHtml } from '../src/utils/seo';

export interface VisitorLimitsEnv {
  /** "on" turns the limits on; anything else is off. */
  VISITOR_LIMITS?: string;
  VISITOR_LIMIT_MINUTE?: string;
  VISITOR_LIMIT_HOUR?: string;
  VISITOR_LIMIT_DAY?: string;
  /** Public Turnstile site key. Without both keys the page is a plain 429. */
  TURNSTILE_SITE_KEY?: string;
  /** Secret. Also signs the pass cookie, so rotating it ends every pass. */
  TURNSTILE_SECRET_KEY?: string;
  VISITOR_COUNTER?: {
    idFromName(name: string): unknown;
    get(id: unknown): { hit(limits: Limits, human: boolean): Promise<Verdict> };
  };
}

export interface Limits {
  minute: number;
  hour: number;
  day: number;
}
export type Window = keyof Limits;
/** `over` is null when the page may be served. `retryAfter` is in seconds. */
export interface Verdict {
  over: Window | null;
  retryAfter: number;
}

export const DAY_MS = 86_400_000;
const WINDOW_MS: Limits = { minute: 60_000, hour: 3_600_000, day: DAY_MS };
const COUNTER_TIMEOUT_MS = 1000;
const PASS_SECONDS = 3600;
const PASS_COOKIE = '__Host-human-pass';
export const HUMAN_CHECK_PATH = '/human-check';

/**
 * Is one more page allowed, given the times (ms, oldest first) of the pages
 * already served? Sliding windows, so there is no double allowance at the turn
 * of a minute. A passed human check lifts the minute limit only.
 */
export function decide(times: readonly number[], now: number, limits: Limits, human: boolean): Verdict {
  for (const window of ['day', 'hour', 'minute'] as const) {
    if (window === 'minute' && human) continue;
    // The Nth most recent page: while it is inside the window, the limit is used up.
    const nth = times[times.length - limits[window]];
    if (nth !== undefined && nth > now - WINDOW_MS[window]) {
      return { over: window, retryAfter: Math.ceil((nth + WINDOW_MS[window] - now) / 1000) };
    }
  }
  return { over: null, retryAfter: 0 };
}

/** The eight groups of an IPv6 address, or null if it is not one. */
function ipv6Groups(address: string): number[] | null {
  if (!/^[0-9a-f:]+$/i.test(address) || !address.includes(':')) return null;
  const [head, tail] = address.split('::').map((part) => (part ? part.split(':') : []));
  const zeros = tail ? Array(Math.max(0, 8 - head.length - tail.length)).fill('0') : [];
  const groups = [...head, ...zeros, ...(tail ?? [])].map((group) => Number.parseInt(group, 16));
  return groups.length === 8 && groups.every((group) => group <= 0xffff) ? groups : null;
}

/** Who a request is counted as: the IPv4 address, or the IPv6 /64 (one home or phone). */
export function visitorKey(address: string | null): string | null {
  if (!address) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(address)) return address;
  const groups = ipv6Groups(address);
  return groups && `${groups.slice(0, 4).map((group) => group.toString(16)).join(':')}::/64`;
}

// --- Search engines and link previews ---------------------------------------
//
// The User-Agent is never proof. What is:
//  1. request.cf.verifiedBotCategory: Cloudflare sets it, a caller cannot. NOT
//     confirmed to be filled in on a Free zone, so nothing depends on it.
//  2. The network. These belong to one company that rents no servers to the
//     public. Google (15169) and Microsoft (8075) must never be added: their
//     cloud customers share them, the 22 December copier included.
//  3. Reverse DNS confirmed by forward DNS, the method Google, Bing and Apple
//     document. Only looked up for a self-declared crawler over its limit.
const VERIFIED_CATEGORIES = new Set(['Search Engine Crawler', 'Page Preview']);
// Meta (publishing depends on it), Twitter/X, LinkedIn, Telegram (three).
const PREVIEW_NETWORKS = new Set([32934, 13414, 14413, 62041, 62014, 59930]);
const CRAWLER_HOSTS: ReadonlyArray<[RegExp, string]> = [
  [/Googlebot|Google-InspectionTool/i, '.googlebot.com'],
  [/bingbot/i, '.search.msn.com'],
  [/Applebot/i, '.applebot.apple.com'],
];

export function isKnownFetcher(cf: { asn?: unknown; verifiedBotCategory?: unknown } | undefined): boolean {
  return VERIFIED_CATEGORIES.has(cf?.verifiedBotCategory as string) || PREVIEW_NETWORKS.has(cf?.asn as number);
}

async function dns(name: string, type: 'PTR' | 'A' | 'AAAA'): Promise<string[]> {
  const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, {
    headers: { Accept: 'application/dns-json' },
    signal: AbortSignal.timeout(2000),
    cf: { cacheEverything: true, cacheTtl: 3600 },
  } as RequestInit);
  if (!res.ok) throw new Error(`DNS answered ${res.status}`);
  const { Answer } = (await res.json()) as { Answer?: Array<{ data: string }> };
  return (Answer ?? []).map(({ data }) => data.replace(/\.$/, '').toLowerCase());
}

export async function isSearchCrawler(userAgent: string, address: string): Promise<boolean> {
  const suffix = CRAWLER_HOSTS.find(([pattern]) => pattern.test(userAgent))?.[1];
  if (!suffix) return false;
  const v6 = ipv6Groups(address);
  const reversed = v6
    ? `${[...v6.map((group) => group.toString(16).padStart(4, '0')).join('')].reverse().join('.')}.ip6.arpa`
    : `${address.split('.').reverse().join('.')}.in-addr.arpa`;
  try {
    const host = (await dns(reversed, 'PTR')).find((name) => name.endsWith(suffix));
    if (!host) return false;
    const same = (candidate: string) =>
      v6 ? ipv6Groups(candidate)?.join() === v6.join() : candidate === address;
    return (await dns(host, v6 ? 'AAAA' : 'A')).some(same);
  } catch (err) {
    // Refused, not allowed: the caller's own DNS server can cause a timeout. A
    // real crawler hit by a DNS outage gets a temporary 429 and comes back.
    console.warn('[visitor-limits] crawler lookup failed', String((err as Error)?.message ?? err));
    return false;
  }
}

// --- The pass: proof of a solved check, tied to the address, for an hour -----

function hmacKey(secret: string): Promise<CryptoKey> {
  const algorithm = { name: 'HMAC', hash: 'SHA-256' };
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), algorithm, false, ['sign', 'verify']);
}
const passMessage = (visitor: string, expires: string) =>
  new TextEncoder().encode(`human-pass:v1:${visitor}:${expires}`);

export async function signPass(secret: string, visitor: string, now: number): Promise<string> {
  const expires = String(Math.floor(now / 1000) + PASS_SECONDS);
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), passMessage(visitor, expires));
  return `${expires}.${[...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export async function verifyPass(secret: string, visitor: string, cookies: string | null, now: number) {
  const match = new RegExp(`(?:^|;\\s*)${PASS_COOKIE}=(\\d{1,12})\\.([0-9a-f]{64})(?:;|$)`).exec(cookies ?? '');
  if (!match || Number(match[1]) * 1000 <= now) return false;
  const signature = Uint8Array.from(match[2].match(/../g)!, (hex) => Number.parseInt(hex, 16));
  // verify() compares in constant time.
  return crypto.subtle.verify('HMAC', await hmacKey(secret), signature, passMessage(visitor, match[1]));
}

// --- The Worker's two entry points -------------------------------------------

function limitsFrom(env: VisitorLimitsEnv): Limits {
  const read = (value: string | undefined, fallback: number) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
  };
  return {
    minute: read(env.VISITOR_LIMIT_MINUTE, 20),
    hour: read(env.VISITOR_LIMIT_HOUR, 200),
    day: read(env.VISITOR_LIMIT_DAY, 600),
  };
}

/** Count this page view. Returns the 429 to send, or null to serve the page. */
export async function limitVisitor(request: Request, env: VisitorLimitsEnv): Promise<Response | null> {
  if (env.VISITOR_LIMITS?.trim().toLowerCase() !== 'on') return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  if (isKnownFetcher((request as { cf?: Parameters<typeof isKnownFetcher>[0] }).cf)) return null;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const address = request.headers.get('CF-Connecting-IP');
    const visitor = visitorKey(address);
    if (!address || !visitor || !env.VISITOR_COUNTER) throw new Error('no visitor address or no counter binding');
    const secret = env.TURNSTILE_SECRET_KEY?.trim();
    const human = Boolean(secret) && (await verifyPass(secret!, visitor, request.headers.get('Cookie'), Date.now()));
    const { over, retryAfter } = await Promise.race([
      env.VISITOR_COUNTER.get(env.VISITOR_COUNTER.idFromName(visitor)).hit(limitsFrom(env), human),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('counter timed out')), COUNTER_TIMEOUT_MS);
      }),
    ]);
    if (!over || (await isSearchCrawler(request.headers.get('User-Agent') ?? '', address))) return null;
    // The window only: no address in the logs.
    console.warn('[visitor-limits] over the limit', over);
    const url = new URL(request.url);
    return limitPage(env, over, retryAfter, url.pathname + url.search);
  } catch (err) {
    console.warn('[visitor-limits] counter failed; allowing', String((err as Error)?.message ?? err));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** POST /human-check: verify the Turnstile token, set the pass, go back to the page. */
export async function handleHumanCheck(request: Request, env: VisitorLimitsEnv): Promise<Response> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  const address = request.headers.get('CF-Connecting-IP');
  const visitor = visitorKey(address);
  const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: { ...noStore, Allow: 'POST' } });
  }
  if (!secret || !address || !visitor) return new Response('Not Found', { status: 404, headers: noStore });

  const origin = new URL(request.url).origin;
  let back = `${origin}/`;
  try {
    const form = await request.formData();
    const target = new URL(String(form.get('next') ?? '/'), origin);
    if (target.origin === origin) back = target.href;
    const verified = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
      body: new URLSearchParams({
        secret,
        response: String(form.get('cf-turnstile-response') ?? '').slice(0, 2048),
        remoteip: address,
      }),
    });
    if (((await verified.json()) as { success?: unknown }).success === true) {
      const pass = await signPass(secret, visitor, Date.now());
      return new Response(null, {
        status: 303,
        headers: {
          ...noStore,
          Location: back,
          'Set-Cookie': `${PASS_COOKIE}=${pass}; Max-Age=${PASS_SECONDS}; Path=/; Secure; HttpOnly; SameSite=Lax`,
        },
      });
    }
  } catch (err) {
    console.warn('[visitor-limits] human check failed', String((err as Error)?.message ?? err));
  }
  return limitPage(env, 'minute', 60, back);
}

// --- The page ----------------------------------------------------------------

function limitPage(env: VisitorLimitsEnv, over: Window, retryAfter: number, next: string): Response {
  const siteKey = env.TURNSTILE_SITE_KEY?.trim();
  // Only the minute limit can be lifted by a check.
  const check = over === 'minute' && siteKey && env.TURNSTILE_SECRET_KEY?.trim();
  const minutes = Math.ceil(retryAfter / 60);
  const [count, ne, en] = minutes < 90 ? [minutes, 'मिनेट', 'minute'] : [Math.ceil(minutes / 60), 'घण्टा', 'hour'];
  const countNe = String(count).replace(/\d/g, (digit) => '०१२३४५६७८९'[Number(digit)]);
  const form = `<form method="post" action="${HUMAN_CHECK_PATH}">
<p>वा तपाईं मानिस नै हुनुहुन्छ भनी पुष्टि गरेर अहिले नै अगाडि बढ्नुहोस्।<br><span lang="en">Or confirm you are human to continue now.</span></p>
<input type="hidden" name="next" value="${escapeHtml(next)}">
<div class="cf-turnstile" data-sitekey="${escapeHtml(siteKey ?? '')}"></div>
<button>अगाडि बढ्नुहोस् · <span lang="en">Continue</span></button>
</form>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`;
  const html = `<!doctype html>
<html lang="ne"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>धेरै पृष्ठ खोलिए · Too many pages | Jawafdehi</title>
<style>body{font:1.1rem/1.6 system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem;color:#1a1a1a;background:#fff}button{font:inherit;min-height:44px;margin-top:1rem;padding:.5rem 1.25rem}a{color:#0b4a8f}</style>
</head><body><main>
<h1>धेरै पृष्ठ खोलिए</h1>
<p>तपाईंको इन्टरनेट ठेगानाबाट छोटो समयमा धेरै पृष्ठ खोलिएका छन्। कृपया ${countNe} ${ne}पछि फेरि प्रयास गर्नुहोस्।</p>
<p>जवाफदेहीमा खाता छ भने <a href="/admin/login">साइन इन गर्नुहोस्</a> र साइटको <a href="/search/">खोजी</a>बाट अभिलेख खोल्नुहोस्।</p>
<section lang="en"><h2>Too many pages</h2>
<p>Too many pages were opened from your internet address in a short time. Please try again in ${count} ${en}${count === 1 ? '' : 's'}.</p>
<p>If you have a Jawafdehi account, please <a href="/admin/login">sign in</a> and open records from <a href="/search/">search</a>.</p></section>
${check ? form : ''}
</main></body></html>`;
  const turnstile = check ? 'https://challenges.cloudflare.com' : "'none'";
  return new Response(html, {
    status: 429,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Retry-After': String(retryAfter),
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
      // This page's own policy; the site-wide one does not change.
      'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; script-src ${turnstile}; frame-src ${turnstile}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  });
}
