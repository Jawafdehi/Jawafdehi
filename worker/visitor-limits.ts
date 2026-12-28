// SPDX-License-Identifier: Hippocratic-3.0
// Limits on record pages, in three levels, plus the human check (Cloudflare
// Turnstile) and the sign-in that raise them.
//
// On 22 Dec 2026 three rented computers posing as desktop Chrome copied 24,330
// pages; on 28 Dec two more took 27,600. The API limits each address, but the
// Worker calls it with its own allowance, so the website had no limit at all.
//
//   anonymous   counted per address
//   checked     counted per BROWSER, so people who share one mobile address stop
//               sharing one allowance; all checked browsers on an address also
//               share a daily ceiling, or solving checks would buy unlimited pages
//   signed in   counted per account, wherever it is used
//
// Page types in VISITOR_CHECK_FIRST ask for the check (or sign-in) from the very
// first page: on 28 Dec the copier moved to home addresses in some 50 countries
// and took a few pages from each, which no limit per address can stop.
//
// The counts live in Durable Objects (worker/visitor-counter.ts). If they fail,
// pages are served uncounted, but the check before a first page still stands: it
// needs no counter.

import { limitPage, type Notice } from './limit-page';

export interface VisitorLimitsEnv {
  /** "on" turns the limits on; anything else is off. */
  VISITOR_LIMITS?: string;
  /** Pages a minute/hour/day, e.g. "20/200/600". */
  VISITOR_LIMIT_ANONYMOUS?: string;
  VISITOR_LIMIT_CHECKED?: string;
  VISITOR_LIMIT_SIGNED_IN?: string;
  /** Pages a day for all checked browsers on one address together. */
  VISITOR_LIMIT_CHECKED_ADDRESS_DAY?: string;
  /** Page types that need the check or a sign-in from the first page, e.g.
   *  "courtcase,entity". Off while either Turnstile key is missing: there would
   *  be no way to pass. */
  VISITOR_CHECK_FIRST?: string;
  /** Lower caps an hour for single page types, e.g. "courtcase=50". */
  VISITOR_HOURLY_CAPS?: string;
  /** Public Turnstile site key. */
  TURNSTILE_SITE_KEY?: string;
  /** Secret. Also signs the pass cookie, so without it there is neither a check
   *  nor a sign-in level, and rotating it ends every pass. */
  TURNSTILE_SECRET_KEY?: string;
  VISITOR_COUNTER?: {
    idFromName(name: string): unknown;
    get(id: unknown): { hit(limits: Limits): Promise<Verdict> };
  };
}

export interface Limits {
  minute: number;
  hour: number;
  day: number;
}
export type Window = keyof Limits;
export type PageType = 'case' | 'entity' | 'material' | 'courtcase' | 'series' | 'document';
/** `over` is null when the page may be served. `retryAfter` is in seconds. */
export interface Verdict {
  over: Window | null;
  retryAfter: number;
}

export const DAY_MS = 86_400_000;
const WINDOW_MS: Limits = { minute: 60_000, hour: 3_600_000, day: DAY_MS };
const COUNTER_TIMEOUT_MS = 1000;
export const HUMAN_CHECK_PATH = '/human-check';
export const SIGN_IN_PATH = '/sign-in';

/**
 * Is one more page allowed, given the times (ms, oldest first) of the pages
 * already served? Sliding windows, so there is no double allowance at the turn
 * of a minute.
 */
export function decide(times: readonly number[], now: number, limits: Limits): Verdict {
  for (const window of ['day', 'hour', 'minute'] as const) {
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
// Named ones only, the same list as the Cloudflare rule (infra,
// terraform/cloudflare/security-rules.tf). Not Cloudflare's categories: "Page
// Preview" also holds Meta's AI search crawler. AI crawlers get no exemption.
//
// The name alone is never proof. Next to it there must be one of:
//  1. request.cf.verifiedBotCategory: Cloudflare sets it, a caller cannot. NOT
//     confirmed to be filled in on a Free zone, so Slack and Discord, which have
//     no other proof, may be limited like anyone else.
//  2. The company's own network. Google (15169) and Microsoft (8075) must never
//     be added: their cloud customers share them, the 22 December copier included.
//  3. Reverse DNS confirmed by forward DNS, the method Google, Bing and Apple
//     document. Only looked up for a self-declared crawler that would be stopped.
const NAMED_FETCHERS =
  /googlebot|google-inspectiontool|bingbot|applebot|duckduckbot|facebookexternalhit|twitterbot|linkedinbot|slackbot|telegrambot|discordbot/i;
const PREVIEW_NETWORKS: ReadonlyArray<[RegExp, readonly number[]]> = [
  [/facebookexternalhit/i, [32934]],
  [/twitterbot/i, [13414]],
  [/linkedinbot/i, [14413]],
  [/telegrambot/i, [62041, 62014, 59930]],
];
const CRAWLER_HOSTS: ReadonlyArray<[RegExp, string]> = [
  [/Googlebot|Google-InspectionTool/i, '.googlebot.com'],
  [/bingbot/i, '.search.msn.com'],
  [/Applebot/i, '.applebot.apple.com'],
];

export function isKnownFetcher(
  userAgent: string,
  cf: { asn?: unknown; verifiedBotCategory?: unknown } | undefined,
): boolean {
  if (!NAMED_FETCHERS.test(userAgent)) return false;
  return (
    Boolean(cf?.verifiedBotCategory) ||
    PREVIEW_NETWORKS.some(([name, networks]) => name.test(userAgent) && networks.includes(cf?.asn as number))
  );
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

// --- The pass: a signed cookie that says which level a browser is on ---------
//
// Not tied to the address: a phone changes address as it moves. Nothing is
// gained by copying a pass around, because its pages are counted by its id.
//
//   checked  solved the human check. `id` is random, one per solved check.
//   member   signed in. `id` is a keyed hash of the account, never the account.
//   few      the check would not load. Counted per address, whatever the id.

export type Level = 'checked' | 'member' | 'few';
export interface Pass {
  level: Level;
  id: string;
}
const PASS_COOKIE = '__Host-visitor-pass';
const PASS_SECONDS: Record<Level, number> = { checked: 86_400, member: 7 * 86_400, few: 3600 };
// A way on for a browser the check cannot load in. Small enough to be useless
// to a copier: 60 pages a day for each address.
const FEW_LIMITS: Limits = { minute: 5, hour: 20, day: 60 };

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const randomHex = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)));

function hmacKey(secret: string): Promise<CryptoKey> {
  const algorithm = { name: 'HMAC', hash: 'SHA-256' };
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), algorithm, false, ['sign', 'verify']);
}
async function hmac(secret: string, message: string): Promise<string> {
  return hex(await crypto.subtle.sign('HMAC', await hmacKey(secret), new TextEncoder().encode(message)));
}

/** The `name=value` of the pass cookie. */
export async function signPass(secret: string, { level, id }: Pass, now: number): Promise<string> {
  const body = `${level}.${id}.${Math.floor(now / 1000) + PASS_SECONDS[level]}`;
  return `${PASS_COOKIE}=${body}.${await hmac(secret, `visitor-pass:v1:${body}`)}`;
}

export async function readPass(secret: string, cookies: string | null, now: number): Promise<Pass | null> {
  const match = new RegExp(
    `(?:^|;\\s*)${PASS_COOKIE}=((checked|member|few)\\.([0-9a-f]{32})\\.(\\d{1,12}))\\.([0-9a-f]{64})(?:;|$)`,
  ).exec(cookies ?? '');
  if (!match || Number(match[4]) * 1000 <= now) return null;
  const signature = Uint8Array.from(match[5].match(/../g)!, (pair) => Number.parseInt(pair, 16));
  const message = new TextEncoder().encode(`visitor-pass:v1:${match[1]}`);
  // verify() compares in constant time.
  const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), signature, message);
  return valid ? { level: match[2] as Level, id: match[3] } : null;
}

// --- Counting ----------------------------------------------------------------

function limitsFrom(value: string | undefined, fallback: Limits): Limits {
  const [minute, hour, day] = (value ?? '').split('/').map(Number);
  return [minute, hour, day].every((n) => Number.isInteger(n) && n > 0) ? { minute, hour, day } : fallback;
}

const levelLimits = (env: VisitorLimitsEnv) => ({
  anonymous: limitsFrom(env.VISITOR_LIMIT_ANONYMOUS, { minute: 20, hour: 100, day: 500 }),
  checked: limitsFrom(env.VISITOR_LIMIT_CHECKED, { minute: 20, hour: 100, day: 500 }),
  member: limitsFrom(env.VISITOR_LIMIT_SIGNED_IN, { minute: 60, hour: 100, day: 500 }),
});

/** Must this page type be preceded by the check? */
const needsCheckFirst = (env: VisitorLimitsEnv, type: PageType | null) =>
  Boolean(type && siteKey(env)) && (env.VISITOR_CHECK_FIRST ?? '').split(',').some((name) => name.trim() === type);

function hourlyCap(env: VisitorLimitsEnv, type: PageType): number | null {
  const entry = (env.VISITOR_HOURLY_CAPS ?? '').split(',').find((item) => item.split('=')[0].trim() === type);
  const cap = Number(entry?.split('=')[1]);
  return Number.isInteger(cap) && cap > 0 ? cap : null;
}

/** Count this page view at the visitor's level. `capped`: the page type's own cap was reached. */
async function count(
  env: VisitorLimitsEnv,
  visitor: string,
  pass: Pass | null,
  type: PageType,
): Promise<Verdict & { capped?: boolean }> {
  const hit = (name: string, limits: Limits) =>
    env.VISITOR_COUNTER!.get(env.VISITOR_COUNTER!.idFromName(name)).hit(limits);
  const limits = levelLimits(env);
  const own = pass && pass.level !== 'few' ? `${pass.level}:${pass.id}` : visitor;

  const cap = hourlyCap(env, type);
  if (cap) {
    const verdict = await hit(`${own}:${type}`, { minute: Infinity, hour: cap, day: Infinity });
    if (verdict.over) return { ...verdict, capped: true };
  }
  if (pass?.level === 'member') return hit(own, limits.member);
  if (pass?.level === 'checked') {
    const verdict = await hit(own, limits.checked);
    if (verdict.over) return verdict;
    const day = Number(env.VISITOR_LIMIT_CHECKED_ADDRESS_DAY) || 3000;
    return hit(`checked-address:${visitor}`, { minute: Infinity, hour: Infinity, day });
  }
  const shared = await hit(own, limits.anonymous);
  return shared.over && pass?.level === 'few' ? hit(`few:${visitor}`, FEW_LIMITS) : shared;
}

/** Count this page view. Returns the page to send instead, or null to serve it. */
export async function limitVisitor(request: Request, env: VisitorLimitsEnv, type: PageType): Promise<Response | null> {
  if (env.VISITOR_LIMITS?.trim().toLowerCase() !== 'on') return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const userAgent = request.headers.get('User-Agent') ?? '';
  if (isKnownFetcher(userAgent, (request as { cf?: Parameters<typeof isKnownFetcher>[1] }).cf)) return null;

  const address = request.headers.get('CF-Connecting-IP');
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  const pass = secret ? await readPass(secret, request.headers.get('Cookie'), Date.now()) : null;
  const url = new URL(request.url);
  const next = url.pathname + url.search;

  // Ahead of the counter and outside its try, so a broken counter opens nothing.
  // The small allowance without a check does not count here, or it would be the
  // way round: a few pages from each of thousands of addresses.
  if (needsCheckFirst(env, type) && (!pass || pass.level === 'few')) {
    if (address && (await isSearchCrawler(userAgent, address))) return null;
    return limitPage({ siteKey: siteKey(env), signIn: true, level: 'anonymous', retryAfter: null, next, first: true });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const visitor = visitorKey(address);
    if (!address || !visitor || !env.VISITOR_COUNTER) throw new Error('no visitor address or no counter binding');
    const { over, retryAfter, capped } = await Promise.race([
      count(env, visitor, pass, type),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('counter timed out')), COUNTER_TIMEOUT_MS);
      }),
    ]);
    if (!over || (await isSearchCrawler(userAgent, address))) return null;
    // The level, window and page type only: no address or account in the logs.
    console.warn('[visitor-limits] over the limit', pass?.level ?? 'anonymous', over, capped ? type : 'all pages');
    const limits = levelLimits(env);
    // After the check, signing in is offered only where it really gives more.
    const signInHelps = pass?.level !== 'checked' || (!capped && limits.member[over] > limits.checked[over]);
    return limitPage({
      siteKey: siteKey(env),
      signIn: Boolean(secret) && signInHelps,
      level: pass?.level ?? 'anonymous',
      retryAfter,
      next,
      courtCases: capped && type === 'courtcase',
    });
  } catch (err) {
    console.warn('[visitor-limits] counter failed; allowing', String((err as Error)?.message ?? err));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// --- Getting a pass ----------------------------------------------------------

const NO_STORE = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
const notFound = () => new Response('Not Found', { status: 404, headers: NO_STORE });
/** The check needs both keys; the secret alone still allows sign-in. */
const siteKey = (env: VisitorLimitsEnv) =>
  (env.TURNSTILE_SECRET_KEY?.trim() && env.TURNSTILE_SITE_KEY?.trim()) || null;

/** The page to go back to: always a path on this site. */
function safeNext(value: unknown, origin: string): string {
  try {
    const target = new URL(String(value ?? '/'), origin);
    // One leading slash, or `//host` would leave the site as a Location.
    if (target.origin === origin) return `/${target.pathname.replace(/^\/+/, '')}${target.search}${target.hash}`;
  } catch {
    // Not a URL.
  }
  return '/';
}

function goTo(location: string, ...cookies: string[]): Response {
  const headers = new Headers({ ...NO_STORE, Location: location });
  for (const cookie of cookies) headers.append('Set-Cookie', `${cookie}; Path=/; Secure; HttpOnly; SameSite=Lax`);
  return new Response(null, { status: 303, headers });
}
const passCookie = async (secret: string, pass: Pass) =>
  `${await signPass(secret, pass, Date.now())}; Max-Age=${PASS_SECONDS[pass.level]}`;

/** The check page again, saying what went wrong. */
const tryAgain = (notice: Notice, next: string) =>
  goTo(`${HUMAN_CHECK_PATH}?${new URLSearchParams({ notice, next })}`);

/**
 * GET /human-check?next=: the check on its own page, for the file viewer and
 * after a failed try. POST: verify the answer, set the pass, go back.
 */
export async function handleHumanCheck(
  request: Request,
  env: VisitorLimitsEnv,
  /** The page type of a path on this site: worker.ts knows the routes. */
  typeOf: (path: string) => PageType | null,
): Promise<Response> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  const address = request.headers.get('CF-Connecting-IP');
  if (!secret || !address) return notFound();
  const url = new URL(request.url);

  if (request.method === 'GET' || request.method === 'HEAD') {
    const notice = url.searchParams.get('notice');
    const next = safeNext(url.searchParams.get('next'), url.origin);
    return limitPage({
      siteKey: siteKey(env),
      signIn: true,
      level: 'anonymous',
      retryAfter: null,
      next,
      first: needsCheckFirst(env, typeOf(new URL(next, url.origin).pathname)),
      notice: notice === 'check' || notice === 'sign-in' ? notice : undefined,
    });
  }
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: { ...NO_STORE, Allow: 'GET, HEAD, POST' } });
  }

  let next = '/';
  try {
    const form = await request.formData();
    next = safeNext(form.get('next'), url.origin);
    if (form.get('without-check')) {
      return goTo(next, await passCookie(secret, { level: 'few', id: randomHex(16) }));
    }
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
      return goTo(next, await passCookie(secret, { level: 'checked', id: randomHex(16) }));
    }
  } catch (err) {
    console.warn('[visitor-limits] human check failed', String((err as Error)?.message ?? err));
  }
  return tryAgain('check', next);
}

// Sign-in runs entirely in the Worker (authorization code + PKCE), so the level
// rests on what the sign-in service tells us directly, never on something the
// browser claims. It asks for `openid` only: no name, no email.
//
// The client and its callback address are the site's existing public sign-in
// app (src/services/public-oidc.ts). ponytail: /consultations/callback is an odd
// name for this, but it is the address already registered in Zitadel; to rename
// it, register the new one there first.
const AUTH = 'https://auth.jawafdehi.org';
const CLIENT_ID = '402399748230743441';
// The org whose login page has Google.
const SCOPE = 'openid urn:zitadel:iam:org:id:377588697018728812';
export const SIGN_IN_CALLBACK_PATH = '/consultations/callback';
const SIGN_IN_COOKIE = '__Host-sign-in';

/** GET /sign-in?next=: off to the sign-in service. */
export async function handleSignIn(request: Request, env: VisitorLimitsEnv): Promise<Response> {
  if (!env.TURNSTILE_SECRET_KEY?.trim() || request.method !== 'GET') return notFound();
  const { origin, searchParams } = new URL(request.url);
  // `;` would end the cookie; a cookie holds about 4 KB.
  const wanted = safeNext(searchParams.get('next'), origin).replace(/;/g, '%3B');
  const next = wanted.length <= 3000 ? wanted : '/';
  const [state, verifier] = [randomHex(16), randomHex(32)];
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: origin + SIGN_IN_CALLBACK_PATH,
    scope: SCOPE,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return goTo(`${AUTH}/oauth/v2/authorize?${query}`, `${SIGN_IN_COOKIE}=${state}.${verifier}.${next}; Max-Age=1800`);
}

/** Back from the sign-in service. Null when this browser started no sign-in here. */
export async function handleSignInCallback(request: Request, env: VisitorLimitsEnv): Promise<Response | null> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  const started = new RegExp(`(?:^|;\\s*)${SIGN_IN_COOKIE}=([0-9a-f]{32})\\.([0-9a-f]{64})\\.([^;]*)`).exec(
    request.headers.get('Cookie') ?? '',
  );
  if (!secret || !started || request.method !== 'GET') return null;
  const { origin, searchParams } = new URL(request.url);
  const [, state, verifier] = started;
  const next = safeNext(started[3], origin);
  const forget = `${SIGN_IN_COOKIE}=; Max-Age=0`;
  try {
    const code = searchParams.get('code');
    if (!code || searchParams.get('state') !== state) throw new Error('no code, or not the sign-in we started');
    const token = await fetch(`${AUTH}/oauth/v2/token`, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: CLIENT_ID,
        redirect_uri: origin + SIGN_IN_CALLBACK_PATH,
        code,
        code_verifier: verifier,
      }),
    });
    if (!token.ok) throw new Error(`token endpoint answered ${token.status}`);
    const { access_token: bearer } = (await token.json()) as { access_token?: unknown };
    const user = await fetch(`${AUTH}/oidc/v1/userinfo`, {
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${bearer}` },
    });
    if (!user.ok) throw new Error(`userinfo answered ${user.status}`);
    const { sub } = (await user.json()) as { sub?: unknown };
    if (typeof sub !== 'string' || !sub) throw new Error('userinfo named no account');
    const id = (await hmac(secret, `visitor-member:v1:${sub}`)).slice(0, 32);
    return goTo(next, await passCookie(secret, { level: 'member', id }), forget);
  } catch (err) {
    console.warn('[visitor-limits] sign-in failed', String((err as Error)?.message ?? err));
    const back = tryAgain('sign-in', next);
    back.headers.append('Set-Cookie', `${forget}; Path=/; Secure; HttpOnly; SameSite=Lax`);
    return back;
  }
}
