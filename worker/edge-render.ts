// SPDX-License-Identifier: Hippocratic-3.0
// Render one record page on request, and decide what the result means.
//
// The render itself is the same `render()` the build pre-renders with (see
// src/entry-server.tsx); this module adds what a request needs and a build does
// not: a short per-call API timeout, an overall deadline, and a verdict the
// Worker can act on — serve it (and cache it), 404, 410, redirect, or give up so the
// edge serves its stale copy or the meta-injection shell instead.

import { encodeMaterialTail, isMaterialTail } from '../src/lib/material-meta';
import type { CaseLinksSearch, CaseLinks, CaseLinksParams } from '../src/lib/case-related';
import { injectIntoTemplate, type TemplateRenderResult } from '../src/lib/ssr-template';
import { courtCaseTails, type EdgeKind } from './edge-cache';

interface FailedQuery {
  reason: string;
  status?: number;
}

/** The slice of entry-server's exports the Worker uses. */
export interface EdgeBundle {
  render(
    url: string,
    seed?: unknown,
    options?: { edge?: boolean; cachedCaseLinks?: CaseLinksSearch },
  ): Promise<
    TemplateRenderResult & { prefetch: { fulfilled: unknown[]; failed: FailedQuery[] } }
  >;
  /** One case search, cut down to its links (src/queries/related-cases.ts). */
  searchCaseLinks(params: CaseLinksParams): Promise<CaseLinks>;
  setApiTimeout(ms: number): void;
  setPrerenderToken(token: string | null): void;
  /** Optional so a bundle built before the export existed still renders. */
  setEdgeSecret?(secret: string | null): void;
  template: string;
}

export interface EdgeRenderConfig {
  /** Per API call. */
  apiTimeoutMs: number;
  /** For the whole page: a court case makes several calls in sequence. */
  deadlineMs: number;
  token: string | null;
  /** The API's `edge` throttle secret (Worker secret EDGE_SSR_API_SECRET). */
  edgeSecret?: string | null;
  /** Case-link searches through the shared cache. Unset: the render searches the API itself. */
  cachedCaseLinks?: CaseLinksSearch;
}

export type EdgeRenderOutcome =
  // `partial`: an entity page whose optional case list failed to load.
  // `courtCases`: the court cases whose data a case page carries.
  | { kind: 'ok'; html: string; tails: string[]; partial?: boolean; courtCases?: string[] }
  | { kind: 'not_found' }
  // The API's 410: the record existed and was withdrawn (a closed case).
  | { kind: 'gone' }
  | { kind: 'moved'; location: string }
  | { kind: 'timeout'; reason: string }
  | { kind: 'error'; reason: string };

const DEADLINE = Symbol('deadline');

interface DehydratedQuery {
  queryKey?: unknown[];
  state?: { data?: unknown };
}

function queryData(dehydratedState: unknown, first: string): unknown[] {
  const queries = (dehydratedState as { queries?: DehydratedQuery[] } | null)?.queries ?? [];
  return queries
    .filter((q) => Array.isArray(q.queryKey) && q.queryKey[0] === first)
    .map((q) => q.state?.data);
}

function materialTailFromId(id: unknown): string | null {
  if (typeof id !== 'string') return null;
  try {
    const { pathname } = new URL(id);
    if (!pathname.startsWith('/material/')) return null;
    const tail = pathname
      .slice('/material/'.length)
      .replace(/\/+$/, '')
      .split('/')
      .map(decodeURIComponent)
      .join('/');
    return isMaterialTail(tail) ? tail : null;
  } catch {
    return null;
  }
}

const TIMEOUT_RE = /timeout|timed out|aborted|ECONNABORTED/i;

type RenderResult = Awaited<ReturnType<EdgeBundle['render']>>;

/** Set the bundle's API client up for one request. */
export function configureApi(bundle: EdgeBundle, config: EdgeRenderConfig): void {
  bundle.setApiTimeout(config.apiTimeoutMs);
  bundle.setPrerenderToken(config.token);
  bundle.setEdgeSecret?.(config.edgeSecret ?? null);
}

/**
 * Render one page and apply every check that holds for ANY page: the deadline,
 * failed and missing prefetches, and a title that proves the component used its
 * data. Returns the render, or the failure outcome. Shared by record pages and
 * search listings, so neither can be cached blank.
 */
async function renderChecked(
  bundle: EdgeBundle,
  path: string,
  config: EdgeRenderConfig,
  needsData = true,
): Promise<{ kind: 'rendered'; result: RenderResult } | Exclude<EdgeRenderOutcome, { kind: 'ok' | 'moved' }>> {
  configureApi(bundle, config);

  const options = config.cachedCaseLinks
    ? { edge: true, cachedCaseLinks: config.cachedCaseLinks }
    : { edge: true };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<typeof DEADLINE>((resolve) => {
    timer = setTimeout(() => resolve(DEADLINE), config.deadlineMs);
  });

  let result: RenderResult | typeof DEADLINE;
  try {
    result = await Promise.race([bundle.render(path, undefined, options), deadline]);
  } catch (err) {
    return { kind: 'error', reason: `render threw: ${String((err as Error)?.message ?? err)}` };
  } finally {
    clearTimeout(timer);
  }
  if (result === DEADLINE) {
    return { kind: 'timeout', reason: `page not rendered within ${config.deadlineMs} ms` };
  }

  const { failed, fulfilled } = result.prefetch;
  // A positive "no such record" (a renamed slug, a retired ident, a hidden
  // draft) is an answer; serve the real 404, exactly as the meta fallback does.
  // A 410 is the stronger answer "it existed and was withdrawn": the Worker
  // serves 410 Gone for it, so crawlers drop the URL for good.
  if (failed.some((f) => f.status === 404)) return { kind: 'not_found' };
  if (failed.some((f) => f.status === 410)) return { kind: 'gone' };
  if (failed.length > 0) {
    const timedOut = failed.every((f) => f.status === undefined && TIMEOUT_RE.test(f.reason));
    const reason = failed.map((f) => (f.status ? `${f.status} ${f.reason}` : f.reason)).join('; ');
    return timedOut ? { kind: 'timeout', reason } : { kind: 'error', reason };
  }
  // Every record route prefetches its record. Nothing fulfilled means a branch
  // stopped matching, and a page with an empty cache is a skeleton: never cache
  // that under a record's URL for an hour.
  if (needsData && fulfilled.length === 0) return { kind: 'error', reason: 'no data was prefetched for this page' };

  // Prefetching is necessary but not sufficient: the page also has to USE what
  // was prefetched. A component reading the cache under a key the prefetch did
  // not write gets a miss, renders its loading skeleton, and never reaches its
  // <Seo> — so the prefetch report is clean, `fulfilled` is non-empty, and the
  // page is still a blank-titled skeleton. That shipped for three days after
  // #465 added a DEV-only element to CaseDetail's query key, and nothing here
  // noticed, because nothing here looked at the output.
  //
  // A record page without a title is never correct, so treat it as a failure:
  // the edge serves its stale copy or the meta-injection shell, and the empty
  // page is not cached under the record's URL for an hour.
  const title = result.helmetContext.helmet?.title?.toString() ?? '';
  if (!/>[^<]+</.test(title)) {
    return { kind: 'error', reason: 'rendered page has no title (component did not consume its data)' };
  }

  return { kind: 'rendered', result };
}

export async function renderEdgePage(
  bundle: EdgeBundle,
  kind: EdgeKind,
  tail: string,
  path: string,
  config: EdgeRenderConfig,
): Promise<EdgeRenderOutcome> {
  const checked = await renderChecked(bundle, path, config);
  // Only a case has a "withdrawn" state, and only its prefetch makes sure the
  // 410 is the API's own JSON one (src/entry-server.tsx). Any other record
  // keeps the answer it always had for a 410: not found.
  if (checked.kind === 'gone' && kind !== 'case') return { kind: 'not_found' };
  if (checked.kind !== 'rendered') return checked;
  const { result } = checked;

  const tails = [tail];
  if (kind === 'case') {
    for (const data of queryData(result.dehydratedState, 'case')) {
      const slug = (data as { slug?: unknown } | null)?.slug;
      if (typeof slug !== 'string' || !slug.trim()) continue;
      // The API resolves a case's earlier slugs (its slug history) to the case
      // itself, so an old URL used to render the whole page a second time with
      // only a rel=canonical pointing at the current one — 200 on a duplicate,
      // which Search Console files under "Alternate page with proper canonical"
      // and still crawls. Send it to the current URL instead, as for materials.
      if (slug !== tail) {
        return { kind: 'moved', location: `/case/${encodeURIComponent(slug)}/` };
      }
    }
  }
  if (kind === 'material') {
    // The API 301s a re-filed document's old address to its new one, and the
    // HTTP client follows it — so the record that came back can be a different
    // document from the one the URL names. Send the reader to its current page
    // (as the meta fallback does) rather than render it under the old URL.
    for (const data of queryData(result.dehydratedState, 'datalake-material')) {
      const current = materialTailFromId((data as { '@id'?: unknown } | null)?.['@id']);
      if (current && current !== tail) {
        return { kind: 'moved', location: `/material/${encodeMaterialTail(current)}` };
      }
    }
  }

  const partial = kind === 'entity' && queryData(result.dehydratedState, 'entity-related-cases').length === 0;
  const courtCases = kind === 'case' ? queryData(result.dehydratedState, 'case').flatMap(courtCaseTails) : undefined;
  return { kind: 'ok', html: injectIntoTemplate(bundle.template, result), tails, partial, courtCases };
}

// A record link in rendered HTML: what a listing exists to provide.
const RECORD_LINK_RE = /href="\/(case|entity|courtcase)\//;

/**
 * Render a crawlable search listing (lib/crawlable-listing.ts).
 *
 * Same checks as a record page, plus one of its own: a listing that rendered
 * no record link has failed, however clean its head. An empty or skeleton list
 * cached for an hour would be the 2026-11-20 outage in another shape — a page
 * that looks fine to every check and leads a crawler nowhere.
 *
 * A "not found" from the search API is not an answer about a listing (the
 * listing is ours, not a record), so it is an error here: the Worker falls back
 * to the pre-rendered /search shell, exactly as it served before this existed.
 */
export async function renderEdgeListing(
  bundle: EdgeBundle,
  path: string,
  config: EdgeRenderConfig,
): Promise<EdgeRenderOutcome> {
  const checked = await renderChecked(bundle, path, config);
  if (checked.kind === 'not_found' || checked.kind === 'gone') {
    return { kind: 'error', reason: 'search API answered 404/410 for a listing' };
  }
  if (checked.kind !== 'rendered') return checked;
  if (!RECORD_LINK_RE.test(checked.result.html)) {
    return { kind: 'error', reason: 'listing rendered no record links' };
  }
  return { kind: 'ok', html: injectIntoTemplate(bundle.template, checked.result), tails: [] };
}

// The link a hub page exists to provide: a case on a hub, a hub on the index.
// Not bare /browse/: the footer links that on every page, loading ones too.
const HUB_CASE_LINK_RE = /href="\/case\//;
const HUB_HUB_LINK_RE = /href="\/browse\/(?:office|charge|district)\//;

/**
 * Render a case hub page (/browse/…, lib/browse-hubs.ts).
 *
 * The record-page checks hold, and a 404 from the hub's own queries (a hub
 * with too few cases, or a page past the last) is a real 404. A hub that
 * rendered no case or hub link has failed, as for a listing.
 */
export async function renderEdgeHub(
  bundle: EdgeBundle,
  path: string,
  config: EdgeRenderConfig,
): Promise<EdgeRenderOutcome> {
  const checked = await renderChecked(bundle, path, config);
  if (checked.kind === 'gone') return { kind: 'not_found' };
  if (checked.kind !== 'rendered') return checked;
  // The index and the district map list hubs; a hub page lists cases.
  const isIndex = /^\/browse(?:\/district)?\/?(?:[?#]|$)/.test(path);
  if (!(isIndex ? HUB_HUB_LINK_RE : HUB_CASE_LINK_RE).test(checked.result.html)) {
    return { kind: 'error', reason: isIndex ? 'hub index rendered no hub links' : 'hub rendered no case links' };
  }
  return { kind: 'ok', html: injectIntoTemplate(bundle.template, checked.result), tails: [] };
}

/**
 * Render the homepage (`/`), or /new-cases/, which is served the same way.
 *
 * The record-page checks hold (no failed or missing prefetch, a real title):
 * a homepage whose stats or featured cases did not load is a skeleton, and
 * caching it would replace a good page with a worse one. A 404 from one of the
 * home queries is not an answer about the homepage, so it is an error here and
 * the Worker serves the pre-rendered page instead. No record-link check: the
 * featured-case list can legitimately be short, and a clean prefetch already
 * proves it loaded.
 */
export async function renderEdgeHome(
  bundle: EdgeBundle,
  config: EdgeRenderConfig,
  path = '/',
  needsData = true,
): Promise<EdgeRenderOutcome> {
  const checked = await renderChecked(bundle, path, config, needsData);
  if (checked.kind === 'not_found' || checked.kind === 'gone') {
    return { kind: 'error', reason: 'an API query for the homepage answered 404/410' };
  }
  if (checked.kind !== 'rendered') return checked;
  return { kind: 'ok', html: injectIntoTemplate(bundle.template, checked.result), tails: [] };
}
