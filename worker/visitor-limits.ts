// SPDX-License-Identifier: Hippocratic-3.0
// Limits on record pages and original files, and the human check (Cloudflare
// Turnstile) and sign-in that raise them.
//
// On 22 Dec 2026 three rented computers posing as desktop Chrome copied 24,330
// pages; on 28 Dec two more took 27,600, then moved to home addresses in some 50
// countries with a few pages from each. The API limits each address, but the
// Worker calls it with its own allowance, so the website had no limit at all.
//
// Visitors are counted by BROWSER, with a signed cookie, because many people in
// Nepal share one mobile address:
//
//   no cookie   first visit, or a program that never keeps one: a few pages per
//               address, then the check
//   new         has our cookie: its own count; all such browsers on one address
//               also share a ceiling, or collecting cookies would buy pages
//   checked     solved the check: a higher count under the same cookie
//   member      signed in: counted per account
//
// Before the check an address only ever leads to the check, never to a stop.
// Page types in VISITOR_CHECK_FIRST ask for the check before the first page.
//
// The counts live in Durable Objects (worker/visitor-counter.ts). If they fail,
// pages are served uncounted, but the check before a first page still stands: it
// needs no counter. Every number is a setting in wrangler.toml.

import { limitPage, type Notice } from './limit-page';

export interface VisitorLimitsEnv {
  /** "on" turns the limits on; anything else is off. */
  VISITOR_LIMITS?: string;
  /** Pages a minute/hour/day, e.g. "20/50/200". What each one means: wrangler.toml. */
  VISITOR_LIMIT_NO_COOKIE?: string;
  VISITOR_LIMIT_NEW?: string;
  VISITOR_LIMIT_NEW_ADDRESS?: string;
  VISITOR_LIMIT_WITHOUT_CHECK?: string;
  VISITOR_LIMIT_CHECKED?: string;
  VISITOR_LIMIT_CHECKED_ADDRESS?: string;
  VISITOR_LIMIT_SIGNED_IN?: string;
  /** Different original files a day. */
  VISITOR_DOCUMENTS?: string;
  VISITOR_DOCUMENTS_SIGNED_IN?: string;
  /** Page types that need the check or a sign-in from the first page, e.g.
   *  "courtcase,entity". Off while either Turnstile key is missing: there would
   *  be no way to pass. */
  VISITOR_CHECK_FIRST?: string;
  /** Network numbers that get the check before the first page of every type. */
  VISITOR_CHECK_NETWORKS?: string;
  /** Lower caps an hour for single page types, e.g. "courtcase=50". */
  VISITOR_HOURLY_CAPS?: string;
  /** Public Turnstile site key. */
  TURNSTILE_SITE_KEY?: string;
  /** Secret. Also signs the pass cookie, so without it there is neither a check
   *  nor a sign-in level, and rotating it ends every pass. */
  TURNSTILE_SECRET_KEY?: string;
  VISITOR_COUNTER?: {
    idFromName(name: string): unknown;
    get(id: unknown): {
      /** `record` false only asks. */
      hit(limits: Limits, record: boolean): Promise<Verdict>;
      open(code: string, limit: number, record: boolean): Promise<Verdict & { fresh: boolean }>;
      giveBack(code: string): Promise<void>;
    };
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
//     confirmed to be filled in on a Free zone, so DuckDuckBot, Slack and Discord, which have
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

/** Null: the lookup failed, so we do not know. Never treat that as yes. */
export async function isSearchCrawler(userAgent: string, address: string): Promise<boolean | null> {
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
    // Not allowed: the caller's own DNS server can cause a timeout. A real
    // crawler hit by a DNS outage is told to come back (crawlerRetry).
    console.warn('[visitor-limits] crawler lookup failed', String((err as Error)?.message ?? err));
    return null;
  }
}

/** Not the check page: its 403 and noindex could take the page out of search results. */
const crawlerRetry = () =>
  new Response('Please try again later.', { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '600' } });

// --- The pass: a signed cookie that says which level a browser is on ---------
//
// Not tied to the address: a phone changes address as it moves. Nothing is
// gained by copying a pass around, because its pages are counted by its id.
//
//   new      a browser we have seen. `id` is random.
//   checked  solved the human check. Keeps its id, so a new check is no new count.
//   member   signed in. `id` is a keyed hash of the account, never the account.
//   few      the check would not load. Counted per address, whatever the id.

export type Level = 'new' | 'checked' | 'member' | 'few';
export interface Pass {
  level: Level;
  id: string;
}
const PASS_COOKIE = '__Host-visitor-pass';
const PASS_SECONDS: Record<Level, number> = { new: 7 * 86_400, checked: 86_400, member: 7 * 86_400, few: 3600 };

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
    `(?:^|;\\s*)${PASS_COOKIE}=((new|checked|member|few)\\.([0-9a-f]{32})\\.(\\d{1,12}))\\.([0-9a-f]{64})(?:;|$)`,
  ).exec(cookies ?? '');
  if (!match || Number(match[4]) * 1000 <= now) return null;
  const signature = Uint8Array.from(match[5].match(/../g)!, (pair) => Number.parseInt(pair, 16));
  const message = new TextEncoder().encode(`visitor-pass:v1:${match[1]}`);
  // verify() compares in constant time.
  const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), signature, message);
  return valid ? { level: match[2] as Level, id: match[3] } : null;
}

// --- Counting ----------------------------------------------------------------

/** A missing or mistyped number throws: caught and logged as a failed counter. */
function limitsFrom(value: string | undefined): Limits {
  const [minute, hour, day] = (value ?? '').split('/').map(Number);
  if (![minute, hour, day].every((n) => Number.isInteger(n) && n > 0)) throw new Error(`bad limit setting "${value}"`);
  return { minute, hour, day };
}
const listed = (setting: string | undefined, item: string) => (setting ?? '').split(',').some((s) => s.trim() === item);

/** Must the check come before the first page? Off while there is no check to pass. */
const needsCheckFirst = (env: VisitorLimitsEnv, type: PageType | null, network?: unknown) =>
  Boolean(type && siteKey(env)) &&
  (listed(env.VISITOR_CHECK_FIRST, type!) || listed(env.VISITOR_CHECK_NETWORKS, String(network)));

function hourlyCap(env: VisitorLimitsEnv, type: PageType): number | null {
  const entry = (env.VISITOR_HOURLY_CAPS ?? '').split(',').find((item) => item.split('=')[0].trim() === type);
  const cap = Number(entry?.split('=')[1]);
  return Number.isInteger(cap) && cap > 0 ? cap : null;
}

interface Counted extends Verdict {
  /** The day's documents are used up, not the pages. */
  documents?: boolean;
  /** Signing in would let the visitor go on at once. */
  signInHelps?: boolean;
  /** Uncount the file this request was the first to open. */
  giveBack?: () => Promise<void>;
}

/** Count this page view. `id` is null when we can set no cookie (no keys yet). */
async function count(
  env: VisitorLimitsEnv,
  visitor: string,
  pass: Pass | null,
  id: string | null,
  type: PageType,
  file: { code: string; text: boolean } | null,
): Promise<Counted> {
  const counter = (name: string) => env.VISITOR_COUNTER!.get(env.VISITOR_COUNTER!.idFromName(name));
  const member = pass?.level === 'member';
  const own = member ? `member:${id}` : id ? `browser:${id}` : visitor;

  // A signed-in reader's text files count as pages only. So does every file while
  // the keys are missing: five for a whole shared address would lock people out.
  const files = file && id && !(member && file.text) ? counter(`${own}:documents`) : null;
  // Without a cookie every request looks like a new browser, and a `few` pass is
  // free to renew, so for both the address has a count too. Used up, it leads to
  // the check: neighbours may have opened those.
  const unproven = !pass || pass.level === 'few';
  const sharedFiles = files && unproven ? counter(`unproven:${visitor}:documents`) : null;
  const fileLimit = Number(member ? env.VISITOR_DOCUMENTS_SIGNED_IN : env.VISITOR_DOCUMENTS);
  if (files) {
    if (!(fileLimit > 0)) throw new Error('bad document limit setting');
    const shared = await sharedFiles?.open(file!.code, fileLimit, false);
    if (shared?.over) return shared;
    const verdict = await files.open(file!.code, fileLimit, false);
    if (verdict.over) return { ...verdict, documents: true };
    // Opened before today: a reload, a download or a second request costs nothing.
    if (!verdict.fresh) return verdict;
  }

  // Every counter this page goes through, the most useful refusal first.
  const checks: Array<{ name: string; limits: Limits; signInHelps?: (over: Window) => boolean }> = [];
  if (id && !pass) {
    // Only this one: a page view without the cookie creates no counter of its own.
    checks.push({ name: `no-cookie:${visitor}`, limits: limitsFrom(env.VISITOR_LIMIT_NO_COOKIE) });
  } else {
    const cap = hourlyCap(env, type);
    if (cap) checks.push({ name: `${own}:${type}`, limits: { minute: Infinity, hour: cap, day: Infinity } });
    const signedIn = limitsFrom(env.VISITOR_LIMIT_SIGNED_IN);
    if (member) {
      checks.push({ name: own, limits: signedIn });
    } else if (pass?.level === 'few') {
      checks.push({ name: `few:${visitor}`, limits: limitsFrom(env.VISITOR_LIMIT_WITHOUT_CHECK) });
    } else {
      const checked = pass?.level === 'checked';
      // Without the keys there is no cookie and no check: neighbours on a shared
      // address then get its whole ceiling, not one browser's share.
      const unchecked = id ? env.VISITOR_LIMIT_NEW : env.VISITOR_LIMIT_NEW_ADDRESS;
      const limits = limitsFrom(checked ? env.VISITOR_LIMIT_CHECKED : unchecked);
      checks.push({ name: own, limits, signInHelps: (over) => signedIn[over] > limits[over] });
      if (pass) {
        checks.push({
          name: `${pass.level}-address:${visitor}`,
          limits: limitsFrom(checked ? env.VISITOR_LIMIT_CHECKED_ADDRESS : env.VISITOR_LIMIT_NEW_ADDRESS),
          signInHelps: () => true,
        });
      }
    }
  }

  // Ask all of them, then count: a refused page must cost nothing anywhere, or
  // reloading would use up the visitor's own or their neighbours' allowance.
  for (const record of [false, true]) {
    const verdicts = await Promise.all(checks.map(({ name, limits }) => counter(name).hit(limits, record)));
    const refused = verdicts.findIndex(({ over }) => over);
    if (refused >= 0) {
      const verdict = verdicts[refused];
      return { ...verdict, signInHelps: checks[refused].signInHelps?.(verdict.over!) };
    }
  }
  if (files) {
    const shared = await sharedFiles?.open(file!.code, fileLimit, true);
    if (shared?.over) return shared;
    const verdict = await files.open(file!.code, fileLimit, true);
    if (verdict.over) return { ...verdict, documents: true };
    if (verdict.fresh) {
      const giveBack = async () => {
        await files.giveBack(file!.code);
        if (shared?.fresh) await sharedFiles!.giveBack(file!.code);
      };
      return { ...verdict, giveBack };
    }
  }
  return { over: null, retryAfter: 0 };
}

const openedFiles = new WeakMap<Request, () => Promise<void>>();

/** A file that could not be sent must not use up one of the day's documents. */
export async function giveBackFailedFile(request: Request, response: Response): Promise<Response> {
  if (!response.ok) {
    try {
      await openedFiles.get(request)?.();
    } catch (err) {
      console.warn('[visitor-limits] could not uncount a file', String((err as Error)?.message ?? err));
    }
  }
  return response;
}

/** First-visit cookies, for withVisitorCookie to add once the page is ready. */
const newCookies = new WeakMap<Request, string>();

export function withVisitorCookie(request: Request, response: Response): Response {
  const cookie = newCookies.get(request);
  if (!cookie) return response;
  const res = new Response(response.body, response);
  res.headers.append('Set-Cookie', `${cookie}; ${COOKIE_ATTRIBUTES}`);
  return res;
}

/** Tell the document viewer why: it reads files with fetch and cannot show our page. */
function forViewer(res: Response, env: VisitorLimitsEnv, type: PageType, why: string): Response {
  if (type === 'document') {
    res.headers.set('X-Visitor-Limit', why);
    res.headers.set('X-Visitor-Limit-Documents', String(env.VISITOR_DOCUMENTS));
  }
  return res;
}

/** Count this page view. Returns the page to send instead, or null to serve it. */
export async function limitVisitor(request: Request, env: VisitorLimitsEnv, type: PageType): Promise<Response | null> {
  if (env.VISITOR_LIMITS?.trim().toLowerCase() !== 'on') return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const userAgent = request.headers.get('User-Agent') ?? '';
  const cf = (request as { cf?: Parameters<typeof isKnownFetcher>[1] }).cf;
  // Nobody skips the limit on original files.
  const crawlers = type !== 'document';
  if (crawlers && isKnownFetcher(userAgent, cf)) return null;

  const address = request.headers.get('CF-Connecting-IP');
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  const pass = secret ? await readPass(secret, request.headers.get('Cookie'), Date.now()) : null;
  const url = new URL(request.url);
  const page = { siteKey: siteKey(env), signIn: Boolean(secret), next: url.pathname + url.search };
  const mayCheck = !pass || pass.level === 'new' || pass.level === 'few';

  // Ahead of the counter and outside its try, so a broken counter opens nothing.
  if (mayCheck && needsCheckFirst(env, type, cf?.asn)) {
    const crawler = crawlers && address ? await isSearchCrawler(userAgent, address) : false;
    if (crawler) return null;
    if (crawler === null) return crawlerRetry();
    return forViewer(limitPage({ ...page, screen: 'check', retryAfter: null, first: true }), env, type, 'pages');
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const visitor = visitorKey(address);
    if (!address || !visitor || !env.VISITOR_COUNTER) throw new Error('no visitor address or no counter binding');
    const id = pass?.id ?? (page.siteKey ? randomHex(16) : null);
    const target = type === 'document' ? url.searchParams.get('url') : null;
    const file = target && {
      // A one-way code: the counter must not know which file it was.
      code: (await hmac(secret || 'no key yet', `visitor-file:v1:${target}`)).slice(0, 16),
      text: /\.(md|txt)$/i.test(target.split(/[?#]/)[0]),
    };
    const { over, retryAfter, documents, signInHelps, giveBack } = await Promise.race([
      count(env, visitor, pass, id, type, file || null),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('counter timed out')), COUNTER_TIMEOUT_MS);
      }),
    ]);
    if (!over) {
      if (giveBack) openedFiles.set(request, giveBack);
      if (secret && id && !pass) newCookies.set(request, await passCookie(secret, { level: 'new', id }));
      return null;
    }
    const crawler = crawlers ? await isSearchCrawler(userAgent, address) : false;
    if (crawler) return null;
    if (crawler === null) return crawlerRetry();
    // The level, window and page type only: no address or account in the logs.
    console.warn('[visitor-limits] over the limit', pass?.level ?? 'no cookie', over, type);

    const member = pass?.level === 'member';
    const screen = documents && !member && secret ? 'documents' : mayCheck && page.siteKey && !documents ? 'check' : 'stop';
    const res = limitPage({
      ...page,
      signIn: page.signIn && !member && (screen !== 'stop' || Boolean(signInHelps)),
      screen,
      retryAfter,
      documents: Number(env.VISITOR_DOCUMENTS),
    });
    return forViewer(res, env, type, screen === 'documents' ? 'documents' : member ? 'signed-in' : 'pages');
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

const COOKIE_ATTRIBUTES = 'Path=/; Secure; HttpOnly; SameSite=Lax';

function goTo(location: string, ...cookies: string[]): Response {
  const headers = new Headers({ ...NO_STORE, Location: location });
  for (const cookie of cookies) headers.append('Set-Cookie', `${cookie}; ${COOKIE_ATTRIBUTES}`);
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
      screen: siteKey(env) ? 'check' : 'stop',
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
    const pass = await readPass(secret, request.headers.get('Cookie'), Date.now());
    // Already above both levels below.
    if (pass?.level === 'member') return goTo(next);
    const id = pass?.id ?? randomHex(16);
    if (form.get('without-check')) {
      return goTo(next, await passCookie(secret, { level: 'few', id }));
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
      return goTo(next, await passCookie(secret, { level: 'checked', id }));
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
    back.headers.append('Set-Cookie', `${forget}; ${COOKIE_ATTRIBUTES}`);
    return back;
  }
}
