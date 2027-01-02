// SPDX-License-Identifier: Hippocratic-3.0
// Limits on record pages and original files, and the human check (Cloudflare
// Turnstile) and sign-in that raise them.
//
// Records are public to read; these limits keep automated bulk copying from
// overloading the site.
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
// pages are served uncounted, but the check before a first page still stands (it
// needs no counter) and original files stay closed. Every number is a setting in wrangler.toml.

import { hasAdminAccess } from '../src/lib/roles';
import { isAdminPath, safeNext } from '../src/lib/safe-next';
import { SIGNED_IN_COOKIE } from '../src/lib/signed-in';
import { isAiCrawler } from './ai-crawlers';
import { limitPage, type Notice } from './limit-page';
import { publishedRecords } from './published-records';

export interface VisitorLimitsEnv {
  /** "on" turns the limits on; anything else is off. */
  VISITOR_LIMITS?: string;
  /** "open" sends original files. Anything else, or nothing, keeps them closed. */
  DOCUMENTS?: string;
  /** Pages a minute/hour/day, e.g. "20/100/500". What each one means: wrangler.toml. */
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
  /** For everyone on one address who is not signed in; "0" = no such limit. */
  VISITOR_DOCUMENTS_ADDRESS?: string;
  /** Page types that need the check or a sign-in from the first page, e.g.
   *  "courtcase,entity". Off while either Turnstile key is missing: there would
   *  be no way to pass. */
  VISITOR_CHECK_FIRST?: string;
  /** Network numbers that get the check before the first page of every type. */
  VISITOR_CHECK_NETWORKS?: string;
  /** Lower caps an hour for single page types, e.g. "courtcase=50". */
  VISITOR_HOURLY_CAPS?: string;
  /** "on" counts records, each kind by itself, with the numbers below. */
  VISITOR_KIND_LIMITS?: string;
  /** Records an hour/a day for each kind, e.g. "case=100/500,material=0/5"; 0 = no limit an hour. */
  VISITOR_KINDS?: string;
  VISITOR_KINDS_SIGNED_IN?: string;
  VISITOR_KINDS_STAFF?: string;
  VISITOR_KINDS_ADMIN?: string;
  /** "on" shows AI crawlers published cases only (worker/ai-crawlers.ts). */
  VISITOR_AI_CRAWLERS?: string;
  /** Shared with the API, which accepts the passes it signs. Unset = no passes. */
  READER_PASS_SECRET?: string;
  /** Browsers on one address that may get an API pass in a day: after the check, and without it. */
  VISITOR_READER_PASSES?: string;
  VISITOR_READER_PASSES_UNCHECKED?: string;
  /** Also proves to the API who is asking for the list of published records. */
  EDGE_SSR_API_SECRET?: string;
  /** Public Turnstile site key. */
  TURNSTILE_SITE_KEY?: string;
  /** Secret. Also signs the pass cookie, so without it there is neither a check
   *  nor a sign-in level, and rotating it ends every pass. */
  TURNSTILE_SECRET_KEY?: string;
  /** "on" keeps a reader's sign-in, encrypted, to read documents with. Anything else is off. */
  READER_SIGN_IN?: string;
  VISITOR_COUNTER?: {
    idFromName(name: string): unknown;
    get(id: unknown): {
      /** `record` false only asks. */
      hit(limits: Limits, record: boolean): Promise<Verdict>;
      open(code: string, limit: number, record: boolean): Promise<FileVerdict>;
      giveBack(code: string): Promise<void>;
      read(code: string, limits: { hour: number; day: number }, record: boolean): Promise<Verdict & { fresh: boolean }>;
      unread(code: string): Promise<void>;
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

/** `fresh`: not opened before today. `left`: how many more today, after this one. */
export interface FileVerdict extends Verdict {
  fresh: boolean;
  left: number;
}

export const DAY_MS = 86_400_000;
const WINDOW_MS: Limits = { minute: 60_000, hour: 3_600_000, day: DAY_MS };
const COUNTER_TIMEOUT_MS = 1000;
export const HUMAN_CHECK_PATH = '/human-check';
export const SIGN_IN_PATH = '/sign-in';
export const SIGN_OUT_PATH = '/sign-out';
export const DOCUMENTS_LEFT_PATH = '/documents-left';
export const READER_PASS_PATH = '/reader-pass';
const READER_PASS_SECONDS = 1800;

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
//     be added: their cloud customers share them.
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
    // Short, because a failed lookup is kept as long as a good one.
    cf: { cacheEverything: true, cacheTtl: 60 },
  } as RequestInit);
  if (!res.ok) throw new Error(`DNS answered ${res.status}`);
  const { Status = 0, Answer } = (await res.json()) as { Status?: number; Answer?: Array<{ data: string }> };
  // A failed lookup also arrives as HTTP 200. Only 0 (found) and 3 (no such name) are answers.
  if (Status !== 0 && Status !== 3) throw new Error(`DNS status ${Status}`);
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
//   member   signed in. `id` is a keyed hash of the account. The account itself is
//            in the pass too, encrypted, for the record of opened documents only:
//            keep it out of logs, counter names and anything the browser can read.
//   few      the check would not load. Counted per address, whatever the id.

export type Level = 'new' | 'checked' | 'member' | 'few';
export interface Pass {
  level: Level;
  id: string;
  /** Members only: the account id at the sign-in service. */
  account?: string;
  /** Members only: whose limits apply. It opens nothing. */
  role?: 'staff' | 'admin';
  /** Members only: no sign-in for the API was kept, and signing in again keeps none: staff
   *  have their own, or it does not fit in a cookie. It opens nothing. */
  noToken?: 'staff' | 'not-kept';
}
const PASS_COOKIE = '__Host-visitor-pass';
const PASS_SECONDS: Record<Level, number> = { new: 7 * 86_400, checked: 86_400, member: 86_400, few: 3600 };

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

const unhex = (text: string) => Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

/** AES-GCM under a key of its own. `boundTo` is checked too: the text opens in no other pass. */
async function accountCipher(secret: string, iv: Uint8Array, boundTo: string, purpose = 'visitor-account-key:v1') {
  const key = await crypto.subtle.importKey('raw', unhex(await hmac(secret, purpose)), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
  return [{ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(boundTo) }, key] as const;
}

/** The `name=value` of the pass cookie: `<level>.<id>.<expires>[.<encrypted account>].<signature>`. */
export async function signPass(secret: string, { level, id, account, role, noToken }: Pass, now: number): Promise<string> {
  let body = `${level}.${id}.${Math.floor(now / 1000) + PASS_SECONDS[level]}`;
  if (level === 'member') {
    if (!account) throw new Error('a member pass needs its account');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const inside = [account, role, noToken && `no-token:${noToken}`].filter(Boolean).join(' ');
    const sealed = await crypto.subtle.encrypt(...(await accountCipher(secret, iv, body)), new TextEncoder().encode(inside));
    body += `.${hex(iv)}${hex(sealed)}`;
  }
  return `${PASS_COOKIE}=${body}.${await hmac(secret, `visitor-pass:v1:${body}`)}`;
}

/** Null for a missing, forged or expired pass, and for a member pass without a readable account. */
export async function readPass(secret: string, cookies: string | null, now: number): Promise<Pass | null> {
  const match = new RegExp(
    `(?:^|;\\s*)${PASS_COOKIE}=((new|checked|member|few)\\.([0-9a-f]{32})\\.(\\d{1,12})(?:\\.([0-9a-f]{58,3000}))?)\\.([0-9a-f]{64})(?:;|$)`,
  ).exec(cookies ?? '');
  if (!match || Number(match[4]) * 1000 <= now) return null;
  const [, body, level, id, expires, sealed] = match;
  // Members have the extra part, nobody else does. Member passes from before it end here.
  if ((level === 'member') !== Boolean(sealed)) return null;
  const message = new TextEncoder().encode(`visitor-pass:v1:${body}`);
  // verify() compares in constant time.
  if (!(await crypto.subtle.verify('HMAC', await hmacKey(secret), unhex(match[6]), message))) return null;
  if (!sealed) return { level: level as Level, id };
  try {
    const cipher = await accountCipher(secret, unhex(sealed.slice(0, 24)), `${level}.${id}.${expires}`);
    const [account, ...marks] = new TextDecoder().decode(await crypto.subtle.decrypt(...cipher, unhex(sealed.slice(24)))).split(' ');
    const role = (['staff', 'admin'] as const).find((name) => marks[0] === name);
    const noToken = (['staff', 'not-kept'] as const).find((why) => marks.includes(`no-token:${why}`));
    return { level: 'member', id, account, ...(role && { role }), ...(noToken && { noToken }) };
  } catch {
    return null;
  }
}

// --- The reader's own sign-in, for the API ------------------------------------
//
// What the sign-in service gave us, encrypted, in a cookie no script can read. Only
// worker/reader-api.ts and /document-preview (worker.ts) open it, to read one document
// or its file as this reader. It opens only
// next to the pass of the same account, and signing out clears both.

const TOKEN_COOKIE = '__Host-reader-token';
const TOKEN_KEY = 'reader-token-key:v1';
/** Browsers drop a cookie over 4096 bytes, name and attributes included. */
const TOKEN_COOKIE_MAX = 3900;

const toBase64Url = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));

/** Null when it would not fit: the reader is then signed in, but reads what everyone reads. */
export async function tokenCookie(secret: string, memberId: string, token: string, seconds: number): Promise<string | null> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await accountCipher(secret, iv, memberId, TOKEN_KEY);
  const sealed = new Uint8Array(await crypto.subtle.encrypt(...cipher, new TextEncoder().encode(token)));
  const cookie = `${TOKEN_COOKIE}=${toBase64Url(iv)}.${toBase64Url(sealed)}; Max-Age=${Math.min(seconds, PASS_SECONDS.member)}`;
  if (cookie.length <= TOKEN_COOKIE_MAX) return cookie;
  console.warn('[visitor-limits] the sign-in does not fit in a cookie', cookie.length);
  return null;
}

/** The signed-in reader's token for the API, or null. Never put it in an answer or a log. */
export async function readerToken(request: Request, env: VisitorLimitsEnv): Promise<string | null> {
  if (env.READER_SIGN_IN !== 'on') return null;
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  const cookies = request.headers.get('Cookie');
  const pass = secret ? await readPass(secret, cookies, Date.now()) : null;
  const sealed = new RegExp(`(?:^|;\\s*)${TOKEN_COOKIE}=([\\w-]{16})\\.([\\w-]{20,4000})(?:;|$)`).exec(cookies ?? '');
  if (!secret || pass?.level !== 'member' || !sealed) return null;
  try {
    const cipher = await accountCipher(secret, fromBase64Url(sealed[1]), pass.id, TOKEN_KEY);
    return new TextDecoder().decode(await crypto.subtle.decrypt(...cipher, fromBase64Url(sealed[2])));
  } catch {
    return null;
  }
}

// --- Counting ----------------------------------------------------------------

/** A missing or mistyped number throws: caught and logged as a failed counter. */
function limitsFrom(value: string | undefined): Limits {
  const [minute, hour, day] = (value ?? '').split('/').map(Number);
  if (![minute, hour, day].every((n) => Number.isInteger(n) && n > 0)) throw new Error(`bad limit setting "${value}"`);
  return { minute, hour, day };
}
function documentLimit(value: string | undefined): number {
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit <= 0) throw new Error(`bad document limit setting "${value}"`);
  return limit;
}
const isOn = (env: VisitorLimitsEnv) => env.VISITOR_LIMITS?.trim().toLowerCase() === 'on';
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

type Kind = 'case' | 'material' | 'courtcase' | 'entity';
/** A record to count by its kind. */
interface Read {
  kind: Kind;
  /** One-way: the counter must not know which record it was. */
  code: string;
  /** Named in a published case. */
  free: boolean;
}

function kindLimits(env: VisitorLimitsEnv, pass: Pass | null, kind: Kind): { hour: number; day: number } {
  const setting =
    pass?.level !== 'member'
      ? env.VISITOR_KINDS
      : { admin: env.VISITOR_KINDS_ADMIN, staff: env.VISITOR_KINDS_STAFF, reader: env.VISITOR_KINDS_SIGNED_IN }[pass.role ?? 'reader'];
  const entry = (setting ?? '').split(',').find((item) => item.split('=')[0].trim() === kind);
  const [hour, day] = (entry?.split('=')[1] ?? '').split('/').map((n) => (n.trim() ? Number(n) : NaN));
  if (!Number.isInteger(hour) || hour < 0 || !Number.isInteger(day) || day <= 0) throw new Error(`bad limit setting for ${kind}`);
  return { hour, day };
}

/**
 * One spelling for a record's address, as the API stores it. A court case also opens
 * with capitals, Nepali digits or without the leading zeros (the API's
 * courts/normalize.py); other shapes of number are left alone there too.
 */
function recordTail(type: PageType, tail: string): string {
  const lower = tail.toLowerCase();
  if (type !== 'courtcase') return lower;
  const digits = lower.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x966));
  const parts = /^([^/]+)\/(\d+)-([a-z][a-z0-9]*)-(\d+)$/.exec(digits);
  return parts ? `${parts[1]}/${parts[2].padStart(3, '0')}-${parts[3]}-${parts[4].padStart(4, '0')}` : lower;
}

/**
 * Null, so that the page limits apply, while this is off and until the list of
 * published records has loaded: readers of those must not meet the lower limits.
 */
async function readOf(env: VisitorLimitsEnv, type: PageType, tail: string | undefined, secret: string): Promise<Read | null> {
  if (env.VISITOR_KIND_LIMITS !== 'on' || type === 'document' || !tail) return null;
  const published = await publishedRecords(env);
  if (!published) return null;
  const record = recordTail(type, tail);
  return {
    kind: type === 'series' ? 'case' : type,
    code: (await hmac(secret, `visitor-record:v1:${type}/${record}`)).slice(0, 16),
    // Also as typed: a case may cite a number that was stored without its zeros.
    free: (await published.has(type, record)) || (await published.has(type, tail.toLowerCase())),
  };
}

interface Counted extends Verdict {
  /** Documents are used up, not pages: the visitor's own, or the address's. */
  documents?: 'documents' | 'address';
  /** After an opened document: how many are left, of how many. */
  left?: number;
  limit?: number;
  /** Signing in would let the visitor go on at once. */
  signInHelps?: boolean;
  /** False when the visitor would be refused again right after the check. */
  checkHelps?: boolean;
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
  /** The document's code. */
  file: string | null,
  read: Read | null,
  aiCrawler: boolean,
): Promise<Counted> {
  const counter = (name: string) => env.VISITOR_COUNTER!.get(env.VISITOR_COUNTER!.idFromName(name));
  const member = pass?.level === 'member';
  const own = member ? `member:${id}` : id ? `browser:${id}` : visitor;

  // The counters a document goes through, the visitor's own first. While the keys
  // are missing it counts as a page only: five for a whole shared address would
  // lock people out.
  const files: Array<{ counter: ReturnType<typeof counter>; limit: number; documents?: Counted['documents'] }> = [];
  if (file && id) {
    const limit = documentLimit(member ? env.VISITOR_DOCUMENTS_SIGNED_IN : env.VISITOR_DOCUMENTS);
    files.push({ counter: counter(`${own}:documents`), limit, documents: 'documents' });
    // Without a cookie every request looks like a new browser, and a `few` pass is
    // free to renew, so for both the address has a count too. Used up, it leads to
    // the check: neighbours may have opened those.
    if (!pass || pass.level === 'few') files.push({ counter: counter(`unproven:${visitor}:documents`), limit });
    // Clearing the cookie and solving the check again gives a new count of one's own.
    if (!member && env.VISITOR_DOCUMENTS_ADDRESS?.trim() !== '0') {
      const shared = documentLimit(env.VISITOR_DOCUMENTS_ADDRESS);
      files.push({ counter: counter(`address:${visitor}:documents`), limit: shared, documents: 'address' });
    }
  }
  const openAll = (record: boolean) =>
    Promise.all(files.map(({ counter: each, limit }) => each.open(file!, limit, record)));
  if (files.length) {
    const verdicts = await openAll(false);
    const { limit } = files[0];
    // Opened before today: a reload, a download or a second request costs nothing.
    if (!verdicts[0].over && !verdicts[0].fresh) return { ...verdicts[0], limit };
    const refused = verdicts.findIndex(({ over }) => over);
    if (refused >= 0) return { ...verdicts[refused], documents: files[refused].documents };
  }

  // Every counter this page goes through, the most useful refusal first.
  const checks: Array<{ name: string; limits: Limits; signInHelps?: boolean; checkHelps?: (over: Window) => boolean }> = [];
  // Kinds have hour and day limits of their own: of the browser's, only the pace is left.
  const paceOnly = (limits: Limits): Limits => (read ? { minute: limits.minute, hour: Infinity, day: Infinity } : limits);
  // In a counter of its own: when the list of published records is missing for a moment
  // and the page limits apply, these views must not already have used them up.
  const pages = read ? `${own}:pace` : own;
  if (aiCrawler) {
    checks.push({ name: `ai-crawler:${visitor}`, limits: limitsFrom(env.VISITOR_LIMIT_CHECKED_ADDRESS), checkHelps: () => false });
  } else if (id && !pass) {
    // Only this one: a page view without the cookie creates no counter of its own.
    checks.push({ name: `no-cookie:${visitor}`, limits: limitsFrom(env.VISITOR_LIMIT_NO_COOKIE) });
  } else {
    const cap = read ? null : hourlyCap(env, type);
    if (cap) {
      const limits = { minute: Infinity, hour: cap, day: Infinity };
      checks.push({ name: `${own}:${type}`, limits, checkHelps: () => false });
    }
    if (member) {
      checks.push({ name: pages, limits: paceOnly(limitsFrom(env.VISITOR_LIMIT_SIGNED_IN)) });
    } else if (pass?.level === 'few') {
      checks.push({ name: `few:${visitor}`, limits: limitsFrom(env.VISITOR_LIMIT_WITHOUT_CHECK) });
    } else {
      const checked = pass?.level === 'checked';
      // Without the keys there is no cookie and no check: neighbours on a shared
      // address then get its whole ceiling, not one browser's share.
      const unchecked = id ? env.VISITOR_LIMIT_NEW : env.VISITOR_LIMIT_NEW_ADDRESS;
      const afterCheck = limitsFrom(env.VISITOR_LIMIT_CHECKED);
      const limits = paceOnly(checked ? afterCheck : limitsFrom(unchecked));
      // The check keeps the browser's count, so it helps only where its limit is
      // higher. An account has a count of its own.
      checks.push({ name: pages, limits, signInHelps: true, checkHelps: (over) => afterCheck[over] > limits[over] });
      if (pass) {
        checks.push({
          name: `${pass.level}-address:${visitor}`,
          limits: limitsFrom(checked ? env.VISITOR_LIMIT_CHECKED_ADDRESS : env.VISITOR_LIMIT_NEW_ADDRESS),
          signInHelps: true,
        });
      }
    }
  }

  // The record, against its kind's limit. Without a cookie, or with a pass that is free
  // to renew, by address: used up there, it leads to the check, because neighbours may
  // have read those.
  // ponytail: so a browser's very first record is not in its own count.
  const unproven = !pass || pass.level === 'few';
  const reads = read && !read.free && !aiCrawler ? counter(`${unproven ? `unproven:${visitor}` : own}:kind:${read.kind}`) : null;
  const perKind = reads && kindLimits(env, pass, read!.kind);
  let giveBackRead: (() => Promise<void>) | undefined;

  // Ask all of them, then count: a refused page must cost nothing anywhere, or
  // reloading would use up the visitor's own or their neighbours' allowance.
  for (const record of [false, true]) {
    if (reads && perKind) {
      const verdict = await reads.read(read!.code, perKind, record);
      if (verdict.over) {
        const spent = read!.kind === 'material' && verdict.over === 'day' && !unproven && !member;
        return {
          ...verdict,
          limit: perKind.day,
          documents: spent ? 'documents' : undefined,
          signInHelps: !member,
          checkHelps: unproven,
        };
      }
      if (record && verdict.fresh) giveBackRead = () => reads.unread(read!.code);
    }
    const verdicts = await Promise.all(checks.map(({ name, limits }) => counter(name).hit(limits, record)));
    const refused = verdicts.findIndex(({ over }) => over);
    if (refused >= 0) {
      await giveBackRead?.();
      const verdict = verdicts[refused];
      const { signInHelps, checkHelps } = checks[refused];
      return { ...verdict, signInHelps, checkHelps: checkHelps?.(verdict.over!) };
    }
  }
  if (!files.length) return { over: null, retryAfter: 0, giveBack: giveBackRead };
  const verdicts = await openAll(true);
  const giveBack = async () => {
    await Promise.all(files.map(({ counter: each }, i) => verdicts[i].fresh && each.giveBack(file!)));
  };
  const refused = verdicts.findIndex(({ over }) => over);
  // Another request took the last one since we asked.
  if (refused >= 0) {
    await giveBack();
    return { ...verdicts[refused], documents: files[refused].documents };
  }
  return { ...verdicts[0], limit: files[0].limit, giveBack };
}

const documentHeaders = (left: number, limit: number, member: boolean): Record<string, string> => ({
  'X-Documents-Left': String(left),
  'X-Documents-Limit': String(limit),
  ...(member ? { 'X-Documents-Signed-In': '1' } : {}),
});

/** What finishVisit still has to do once the page or file is ready. */
interface Visit {
  /** The first visit's cookie. */
  cookie?: string;
  /** Headers for a file that was sent. */
  headers?: Record<string, string>;
  /** A document that could not be sent must not use up one of the day's. */
  giveBack?: () => Promise<void>;
}
const visits = new WeakMap<Request, Visit>();

/** Every response of the site passes here last. */
export async function finishVisit(request: Request, response: Response): Promise<Response> {
  const visit = visits.get(request);
  if (!visit) return response;
  const failed = response.status >= 400;
  // A redirect too: the reader's next request is for the same record.
  if (response.status >= 300) {
    try {
      await visit.giveBack?.();
    } catch (err) {
      console.warn('[visitor-limits] could not uncount a record', String((err as Error)?.message ?? err));
    }
  }
  const res = new Response(response.body, response);
  if (visit.cookie) res.headers.append('Set-Cookie', `${visit.cookie}; ${COOKIE_ATTRIBUTES}`);
  if (visit.headers && !failed) {
    for (const [name, value] of Object.entries(visit.headers)) res.headers.set(name, value);
    // A stored copy would show an old number, and open without being counted.
    res.headers.set('Cache-Control', 'private, no-store');
  }
  return res;
}

/**
 * GET /reader-pass: what the page sends to the API (X-Reader-Pass), which counts the
 * browser by it: `<level>.<id>.<expires>.<signature>`. The API knows two levels:
 * `member`, and `checked` for everyone who is not signed in.
 *
 * A browser that has not done the check gets one too, or it could only be counted by
 * its address. An address gets fewer of those. 403 = the check would help.
 */
export async function handleReaderPass(request: Request, env: VisitorLimitsEnv): Promise<Response> {
  const shared = env.READER_PASS_SECRET?.trim();
  if (!shared || !siteKey(env) || !isOn(env) || request.method !== 'GET') return notFound();
  const refuse = (status: number) => new Response(null, { status, headers: NO_STORE });
  const secret = env.TURNSTILE_SECRET_KEY!.trim();
  const pass = await readPass(secret, request.headers.get('Cookie'), Date.now());
  const { level, id }: Pass = pass ?? { level: 'new', id: randomHex(16) };
  if (level !== 'member') {
    const checked = level === 'checked';
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const visitor = visitorKey(request.headers.get('CF-Connecting-IP'));
      if (!visitor) throw new Error('no visitor address');
      const counter = env.VISITOR_COUNTER!.get(env.VISITOR_COUNTER!.idFromName(`passes:${checked ? 'checked' : 'unchecked'}:${visitor}`));
      const limit = documentLimit(checked ? env.VISITOR_READER_PASSES : env.VISITOR_READER_PASSES_UNCHECKED);
      const { over } = await Promise.race([
        counter.open(id, limit, true),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('counter timed out')), COUNTER_TIMEOUT_MS);
        }),
      ]);
      if (over) {
        // Many real readers can share an address: this line shows when the number is too low.
        console.warn('[visitor-limits] no reader pass: too many browsers on one address today', level);
        return refuse(checked ? 429 : 403);
      }
    } catch (err) {
      console.warn('[visitor-limits] no reader pass', String((err as Error)?.message ?? err));
      return refuse(503);
    } finally {
      clearTimeout(timer);
    }
  }
  const body = `${level === 'member' ? 'member' : 'checked'}.${id}.${Math.floor(Date.now() / 1000) + READER_PASS_SECONDS}`;
  const headers = new Headers({ ...NO_STORE, 'Content-Type': 'text/plain' });
  if (!pass) headers.append('Set-Cookie', `${await passCookie(secret, { level, id })}; ${COOKIE_ATTRIBUTES}`);
  return new Response(`${body}.${await hmac(shared, `reader-pass:v1:${body}`)}`, { headers });
}

/** GET /documents-left: how many documents this visitor can still open today. Uses none up. */
export async function handleDocumentsLeft(request: Request, env: VisitorLimitsEnv): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: { ...NO_STORE, Allow: 'GET, HEAD' } });
  }
  let headers = {};
  // No numbers while documents are closed: the site would promise some.
  if (env.DOCUMENTS === 'open' && isOn(env) && siteKey(env)) {
    try {
      const pass = await readPass(env.TURNSTILE_SECRET_KEY!.trim(), request.headers.get('Cookie'), Date.now());
      // None without a sign-in for the API, as /document-preview asks: no file opens then.
      if (pass && (await readerToken(request, env))) {
        const limit = documentLimit(env.VISITOR_DOCUMENTS_SIGNED_IN);
        const counter = env.VISITOR_COUNTER!.get(env.VISITOR_COUNTER!.idFromName(`member:${pass.id}:documents`));
        headers = documentHeaders((await counter.open('', limit, false)).left, limit, true);
      }
    } catch (err) {
      console.warn('[visitor-limits] could not read the documents left', String((err as Error)?.message ?? err));
    }
  }
  return new Response(null, { headers: { ...NO_STORE, ...headers } });
}

/** Tell the document viewer why: it reads files with fetch and cannot show our page. */
function forViewer(res: Response, env: VisitorLimitsEnv, type: PageType, why: string): Response {
  if (type === 'document') {
    res.headers.set('X-Visitor-Limit', why);
    res.headers.set('X-Visitor-Limit-Documents', String(env.VISITOR_DOCUMENTS));
  }
  return res;
}

/** Original files are closed. No X-Visitor-Limit: the viewer says that documents are closed. */
export function documentsClosed(): Response {
  const text = 'कागजातहरू अहिलेका लागि बन्द छन्।\nDocuments are closed for the moment.';
  return new Response(text, { status: 403, headers: { ...NO_STORE, 'Content-Type': 'text/plain; charset=utf-8' } });
}

/**
 * Original files need an account. Closed where signing in would not help, so as not to
 * ask in a circle: nobody can, or this is staff, whose sign-in we don't keep. A reader
 * whose sign-in could not be kept is told so. One that ran out has no such mark.
 */
export async function signInFirst(request: Request, env: VisitorLimitsEnv): Promise<Response> {
  if (!isOn(env) || !siteKey(env) || env.READER_SIGN_IN !== 'on') return documentsClosed();
  const pass = await readPass(env.TURNSTILE_SECRET_KEY!.trim(), request.headers.get('Cookie'), Date.now());
  if (pass?.noToken === 'staff') return documentsClosed();
  const screen = pass?.noToken ? 'no-token' : 'sign-in';
  const url = new URL(request.url);
  const page = limitPage({ screen, siteKey: null, signIn: screen === 'sign-in', retryAfter: null, next: url.pathname + url.search });
  return forViewer(page, env, 'document', screen);
}

/** Count this page view. Returns the page to send instead, or null to serve it. */
export async function limitVisitor(
  request: Request,
  env: VisitorLimitsEnv,
  type: PageType,
  /** The record's address after its type, decoded; none for a file. */
  tail?: string,
): Promise<Response | null> {
  if (type === 'document' && !(isOn(env) && siteKey(env))) {
    return documentsClosed(); // Nobody could be counted.
  }
  if (!isOn(env)) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const userAgent = request.headers.get('User-Agent') ?? '';
  const cf = (request as { cf?: Parameters<typeof isKnownFetcher>[1] }).cf;
  // Nobody skips the limit on original files.
  const crawlers = type !== 'document';
  if (crawlers && isKnownFetcher(userAgent, cf)) return null;
  const aiCrawler = crawlers && isAiCrawler(env, userAgent);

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
    const target = type === 'document' ? url.searchParams.get('material') : null;
    // A one-way code: the counter must not know which document it was.
    const file = target && (await hmac(secret || 'no key yet', `visitor-file:v1:${target}`)).slice(0, 16);
    const read = id && secret ? await readOf(env, type, tail, secret) : null;
    const { over, retryAfter, documents, signInHelps, checkHelps, left, limit, giveBack } = await Promise.race([
      count(env, visitor, pass, id, type, file || null, read, aiCrawler),
      new Promise<never>((_, reject) => {
        // A file is refused when this fails, so it gets longer.
        const patience = type === 'document' ? 5 * COUNTER_TIMEOUT_MS : COUNTER_TIMEOUT_MS;
        timer = setTimeout(() => reject(new Error('counter timed out')), patience);
      }),
    ]);
    const member = pass?.level === 'member';
    if (!over) {
      visits.set(request, {
        giveBack,
        headers:
          type === 'document' && left !== undefined && limit !== undefined ? documentHeaders(left, limit, member) : undefined,
        cookie: secret && id && !pass && !aiCrawler ? await passCookie(secret, { level: 'new', id }) : undefined,
      });
      return null;
    }
    const crawler = crawlers ? await isSearchCrawler(userAgent, address) : false;
    if (crawler) return null;
    if (crawler === null) return crawlerRetry();
    // The level, window and page type only: no address or account in the logs.
    console.warn('[visitor-limits] over the limit', pass?.level ?? 'no cookie', over, type);

    const screen = documents ? (member ? 'stop' : documents) : mayCheck && page.siteKey && checkHelps !== false ? 'check' : 'stop';
    const res = limitPage({
      ...page,
      signIn: page.signIn && !member && (screen !== 'stop' || Boolean(signInHelps)),
      screen,
      retryAfter,
      documents: read ? limit : Number(env.VISITOR_DOCUMENTS),
    });
    return forViewer(res, env, type, member ? 'signed-in' : (documents ?? 'pages'));
  } catch (err) {
    console.warn('[visitor-limits] counter failed', type, String((err as Error)?.message ?? err));
    if (type !== 'document') return null;
    return new Response('Please try again later.', { status: 503, headers: { ...NO_STORE, 'Retry-After': '60' } });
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
      first: needsCheckFirst(env, typeOf(new URL(next, url.origin).pathname), (request as { cf?: { asn?: number } }).cf?.asn),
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
// Roles live in two Zitadel projects: the public one says what a person may do in
// the API and /admin, and the staff sign-in client lets in only people with a grant
// in Internal Tools.
const PUBLIC_PROJECT = '377760393168159088';
const INTERNAL_PROJECT = '377590446026654060';
const SCOPE = [
  'openid',
  // The org whose login page has Google.
  'urn:zitadel:iam:org:id:377588697018728812',
  // Both projects' roles in userinfo. They make the access token stronger, so no
  // script, log or error ever gets it: only tokenCookie, encrypted.
  'urn:zitadel:iam:org:projects:roles',
  `urn:zitadel:iam:org:project:id:${INTERNAL_PROJECT}:aud`,
].join(' ');
/** With this the API accepts the token (as in src/services/public-oidc.ts). */
const API_SCOPE = `urn:zitadel:iam:org:project:id:${PUBLIC_PROJECT}:aud`;
export const SIGN_IN_CALLBACK_PATH = '/consultations/callback';
const SIGN_IN_COOKIE = '__Host-sign-in';

/** A person's role names in one project; none when the claim is missing or odd. */
function rolesIn(claims: Record<string, unknown>, project: string): string[] {
  const roles = claims[`urn:zitadel:iam:org:project:${project}:roles`];
  return roles && typeof roles === 'object' && !Array.isArray(roles) ? Object.keys(roles) : [];
}

/**
 * On to the staff sign-in (src/pages/CaseworkLogin.tsx), which stores the token the
 * admin pages need. After `#`, so that neither value reaches a server or its logs.
 */
const staffSignIn = (next: string, account = '', choose = false) =>
  `/admin/login#${new URLSearchParams({ start: account, next, ...(choose && { choose: '1' }) })}`;

/** For the page's "Sign out" button. The one cookie here that scripts may read. */
const signedInCookie = (on: boolean) =>
  `${SIGNED_IN_COOKIE}=${on ? `1; Max-Age=${PASS_SECONDS.member}` : '; Max-Age=0'}; Path=/; Secure; SameSite=Lax`;

/** POST /sign-out: forget the reader pass and sign-in. The staff session is ended by the admin pages. */
export function handleSignOut(request: Request): Response {
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: { ...NO_STORE, Allow: 'POST' } });
  }
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    return new Response('Forbidden', { status: 403, headers: NO_STORE });
  }
  const headers = new Headers(NO_STORE);
  for (const name of [PASS_COOKIE, TOKEN_COOKIE]) headers.append('Set-Cookie', `${name}=; Max-Age=0; ${COOKIE_ATTRIBUTES}`);
  headers.append('Set-Cookie', signedInCookie(false));
  return new Response(null, { status: 204, headers });
}

/**
 * GET /sign-in?next=: off to the sign-in service. The one address for readers and staff.
 * `choose` always shows the accounts; `no-access` says that an account cannot open /admin.
 */
export async function handleSignIn(request: Request, env: VisitorLimitsEnv): Promise<Response> {
  if (request.method !== 'GET') return notFound();
  const { origin, searchParams } = new URL(request.url);
  // Empty when no page was asked for: staff then land on the dashboard.
  // `;` would end the cookie; a cookie holds about 4 KB.
  const wanted = searchParams.get('next') ? safeNext(searchParams.get('next'), origin).replace(/;/g, '%3B') : '';
  const next = wanted.length <= 3000 ? wanted : '';
  if (searchParams.has('no-access')) {
    return limitPage({ screen: 'no-access', siteKey: null, signIn: false, retryAfter: null, next: next || '/admin' });
  }
  // No secret, no reader pass. Staff must still get in.
  if (!env.TURNSTILE_SECRET_KEY?.trim()) return goTo(staffSignIn(next, '', searchParams.has('choose')));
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
    scope: env.READER_SIGN_IN === 'on' ? `${SCOPE} ${API_SCOPE}` : SCOPE,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    ...(searchParams.has('choose') && { prompt: 'select_account' }),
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
  const next = started[3] && safeNext(started[3], origin);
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
    // A parse error quotes the text it could not read, here a token: never log it.
    const { access_token: bearer, expires_in: lifetime } = (await token.json().catch(() => {
      throw new Error('token endpoint sent no JSON');
    })) as { access_token?: unknown; expires_in?: unknown };
    const user = await fetch(`${AUTH}/oidc/v1/userinfo`, {
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${bearer}` },
    });
    if (!user.ok) throw new Error(`userinfo answered ${user.status}`);
    const claims = (await user.json().catch(() => {
      throw new Error('userinfo sent no JSON');
    })) as Record<string, unknown>;
    const { sub } = claims;
    if (typeof sub !== 'string' || !sub) throw new Error('userinfo named no account');
    const id = (await hmac(secret, `visitor-member:v1:${sub}`)).slice(0, 32);
    // Roles only choose the page and the limits. The staff client, /admin and the API each check for themselves.
    const roles = rolesIn(claims, PUBLIC_PROJECT);
    const admin = roles.includes('admin');
    const staff = hasAdminAccess(roles, admin);
    const role = env.VISITOR_KIND_LIMITS !== 'on' ? undefined : admin ? 'admin' : staff ? 'staff' : undefined;
    const staffClient = staff && rolesIn(claims, INTERNAL_PROJECT).length > 0;
    let target = next || '/';
    if (staffClient) target = staffSignIn(next, sub);
    // Sending them on would loop (/admin asks to sign in again) or strand them on Zitadel's account list.
    else if (isAdminPath(next)) target = `${SIGN_IN_PATH}?${new URLSearchParams({ 'no-access': '1', next })}`;
    // Not for people the staff client lets in: they get a token of their own there.
    const keep = env.READER_SIGN_IN === 'on' && !staffClient && typeof bearer === 'string' && Number(lifetime) > 0;
    const own = keep ? await tokenCookie(secret, id, bearer as string, Math.floor(Number(lifetime))) : null;
    const noToken = env.READER_SIGN_IN !== 'on' || own ? undefined : staffClient ? 'staff' : 'not-kept';
    const pass = await passCookie(secret, { level: 'member', id, account: sub, role, noToken });
    // Without one, an earlier account's must not stay behind.
    const res = goTo(target, pass, own ?? `${TOKEN_COOKIE}=; Max-Age=0`, forget);
    // Not for staff: they get a session of their own, which only the admin pages can end.
    res.headers.append('Set-Cookie', signedInCookie(!staffClient));
    return res;
  } catch (err) {
    console.warn('[visitor-limits] sign-in failed', String((err as Error)?.message ?? err));
    const back = tryAgain('sign-in', next || '/');
    back.headers.append('Set-Cookie', `${forget}; ${COOKIE_ATTRIBUTES}`);
    return back;
  }
}
