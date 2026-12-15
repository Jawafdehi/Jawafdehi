
export type SearchIconName =
  | "BookOpen"
  | "Bot"
  | "Building2"
  | "FileText"
  | "FileType"
  | "HeartHandshake"
  | "Home"
  | "Info"
  | "MessageCircle"
  | "MessagesSquare"
  | "Newspaper"
  | "Search"
  | "ShieldCheck"
  | "Users";

export type SearchIndexGroup = "pages" | "updates" | "cases" | "entities";

export type SearchIndexEntry = {
  path: string;
  title?: string;
  titleKey?: string;
  description?: string;
  descriptionKey?: string;
  keywords: string[];
  icon: SearchIconName;
  group: SearchIndexGroup;
  lines?: SearchIndexLine[];
};

export type SearchIndexLine = {
  line: number;
  text: string;
  sectionId?: string;
};

export type SearchIndexFile = {
  version: 1;
  generatedAt: string;
  entries: SearchIndexEntry[];
};

// SEO, sitemap and search metadata. A route carrying this block is pre-rendered
// at build time by scripts/pre-render.ts; a route without one is client-rendered
// only, because it is dynamic, auth-gated, or a redirect.
export type StaticPageMeta = {
  titleKey: string;
  descriptionKey: string;
  keywords: string[];
  icon: SearchIconName;
  sitemapTitle: string;
  excludeFromSearch?: boolean;
  excludeFromSitemap?: boolean;
};

export type StaticSiteRoute = { path: string } & StaticPageMeta;

// Whether the route renders inside the site chrome (<AppLayout>) or full-screen.
export type RouteChrome = "app" | "standalone";

/**
 * Routes that exist but must never appear in a search index.
 *
 * ⚠️ This is a `noindex` flag, NOT a robots.txt `Disallow`, and the two are
 * mutually defeating. `Disallow` stops the fetch, so an already-indexed URL
 * stays indexed forever — the crawler can no longer re-read the page to learn it
 * should be dropped. `noindex` is the only directive that removes, and the page
 * has to stay crawlable for it to be seen. Never reach for both at once.
 *
 * `/admin` is why this exists: it answered 200 with the SPA shell, carried no
 * title, no meta robots and no X-Robots-Tag, and robots.txt did not cover it, so
 * Google indexed the staff panel and spent most of its crawl budget there.
 */
export type SiteRoute = { path: string; chrome: RouteChrome; noindex?: true } &
  Partial<StaticPageMeta>;

export type UpdateRouteEntry = {
  id: string;
  title: string;
};

// The one route table for the site.
//
// This used to be three lists kept in step by hand: `<Route path>` in App.tsx,
// PRE_RENDERED_STATIC_ROUTES here, and hand-written regexes in route-patterns.ts
// for the Worker. Nothing enforced agreement, and each way of disagreeing failed
// differently — a route missing from the Worker's list 404s at the edge while
// working fine in dev; a route missing here is never pre-rendered and ships
// without meta tags.
//
// Now App.tsx renders its `<Route>`s from this table, route-patterns.ts matches
// against it with React Router's own matcher, and PRE_RENDERED_STATIC_ROUTES is
// a filtered view of it. A route exists once.
//
// Paths use React Router pattern syntax (`:param`, `*` splat). React Router ranks
// matches by specificity, not declaration order, so the order below is for human
// readers only — `/updates/preview` still beats `/updates/:slug`.
//
// The catch-all `*` is deliberately absent: it exists to render NotFound, and a
// table entry matching every path would tell the Worker that every path is real.
//
// MUST stay free of component imports — the Worker imports this table, and
// pulling React into the edge bundle would be a large regression.
export const SITE_ROUTES = [
  // Standalone, outside the site chrome. None of these is a public page: the
  // embed is a widget duplicating a case, the viewer is a document frame, and
  // the admin is the auth-gated staff panel — so all carry noindex.
  { path: "/embed/case/:id", chrome: "standalone", noindex: true },
  { path: "/document-viewer", chrome: "standalone", noindex: true },
  { path: "/admin/*", chrome: "standalone", noindex: true },
  // Back-compat: the casework portal moved from /portal to /admin.
  { path: "/portal/*", chrome: "standalone", noindex: true },

  {
    path: "/",
    chrome: "app",
    titleKey: "nav.home",
    descriptionKey: "searchCommand.descriptions.home",
    keywords: ["home", "jawafdehi", "start"],
    icon: "Home",
    sitemapTitle: "Jawafdehi — Nepal Open Corruption Database",
  },
  {
    path: "/search",
    chrome: "app",
    titleKey: "searchCommand.pageTitles.archiveSearch",
    descriptionKey: "searchCommand.descriptions.archiveSearch",
    keywords: ["search", "archive", "cases", "entities", "documents"],
    icon: "Search",
    sitemapTitle: "Archive Search — Jawafdehi",
  },
  {
    path: "/faq",
    chrome: "app",
    titleKey: "nav.faq",
    descriptionKey: "searchCommand.descriptions.faq",
    keywords: ["faq", "questions", "answers", "reporting", "privacy", "volunteer", "funding"],
    icon: "BookOpen",
    sitemapTitle: "FAQ — Jawafdehi",
  },
  {
    path: "/our-process",
    chrome: "app",
    titleKey: "nav.ourProcess",
    descriptionKey: "searchCommand.descriptions.process",
    keywords: ["process", "verification", "methodology"],
    icon: "ShieldCheck",
    sitemapTitle: "Our Process — Jawafdehi",
  },
  {
    path: "/commitment",
    chrome: "app",
    titleKey: "nav.ourCommitment",
    descriptionKey: "searchCommand.descriptions.commitment",
    keywords: ["commitment", "principles", "trust"],
    icon: "FileText",
    sitemapTitle: "Our Commitment — Jawafdehi",
  },
  {
    path: "/press-kit",
    chrome: "app",
    titleKey: "footer.pressKit",
    descriptionKey: "searchCommand.descriptions.pressKit",
    keywords: ["press", "kit", "media", "logo", "brand", "assets", "journalist"],
    icon: "Newspaper",
    sitemapTitle: "Press Kit — Jawafdehi",
  },
  {
    path: "/volunteer",
    chrome: "app",
    titleKey: "nav.volunteer",
    descriptionKey: "searchCommand.descriptions.volunteer",
    keywords: ["volunteer", "contribute", "help"],
    icon: "HeartHandshake",
    sitemapTitle: "Volunteer — Jawafdehi",
  },
  { path: "/volunteer/apply", chrome: "app", noindex: true },
  {
    path: "/donate",
    chrome: "app",
    titleKey: "nav.donate",
    descriptionKey: "searchCommand.descriptions.donate",
    keywords: ["donate", "donation", "support", "fund", "give", "contribute"],
    icon: "HeartHandshake",
    sitemapTitle: "Donate — Jawafdehi",
  },
  {
    path: "/donate/success",
    chrome: "app",
    titleKey: "nav.donate",
    descriptionKey: "searchCommand.descriptions.donate",
    keywords: ["donate", "donation", "support", "success", "payment"],
    icon: "HeartHandshake",
    sitemapTitle: "Donation Success — Jawafdehi",
    excludeFromSearch: true,
    excludeFromSitemap: true,
  },
  {
    path: "/donate/cancel",
    chrome: "app",
    titleKey: "nav.donate",
    descriptionKey: "searchCommand.descriptions.donate",
    keywords: ["donate", "donation", "support", "cancel", "payment"],
    icon: "HeartHandshake",
    sitemapTitle: "Donation Cancelled — Jawafdehi",
    excludeFromSearch: true,
    excludeFromSitemap: true,
  },
  {
    path: "/about",
    chrome: "app",
    titleKey: "nav.about",
    descriptionKey: "searchCommand.descriptions.about",
    keywords: ["about", "mission", "jawafdehi"],
    icon: "Info",
    sitemapTitle: "About — Jawafdehi",
  },
  {
    path: "/team",
    chrome: "app",
    titleKey: "nav.team",
    descriptionKey: "searchCommand.descriptions.team",
    keywords: ["team", "people", "members"],
    icon: "Users",
    sitemapTitle: "Our Team — Jawafdehi",
  },
  {
    path: "/products",
    chrome: "app",
    titleKey: "nav.products",
    descriptionKey: "searchCommand.descriptions.products",
    keywords: ["products", "tools", "platforms"],
    icon: "FileText",
    sitemapTitle: "Products — Jawafdehi",
  },
  {
    path: "/engineering",
    chrome: "app",
    titleKey: "nav.engineering",
    descriptionKey: "searchCommand.descriptions.engineering",
    keywords: ["engineering", "open source", "github", "code", "developers", "stack"],
    icon: "FileType",
    sitemapTitle: "Engineering — Jawafdehi",
  },
  {
    path: "/engineering/ai-safety",
    chrome: "app",
    titleKey: "nav.aiSafety",
    descriptionKey: "searchCommand.descriptions.aiSafety",
    keywords: ["ai safety", "ai", "chat", "evals", "citations", "prompt injection", "engineering"],
    icon: "ShieldCheck",
    sitemapTitle: "AI Safety — Jawafdehi",
  },
  {
    path: "/ai",
    chrome: "app",
    titleKey: "mcp.meta.title",
    descriptionKey: "searchCommand.descriptions.mcp",
    keywords: ["mcp", "ai", "claude", "chatgpt", "openai", "gemini", "chat", "connector", "api", "model context protocol"],
    icon: "Bot",
    sitemapTitle: "Connect your AI — Jawafdehi",
  },
  {
    path: "/likhit",
    chrome: "app",
    titleKey: "likhit.meta.title",
    descriptionKey: "searchCommand.descriptions.likhit",
    keywords: ["likhit", "markdown", "pdf", "doc", "docx", "ocr", "devanagari", "nepali", "converter", "markitdown"],
    icon: "FileType",
    sitemapTitle: "likhit — Nepali documents to Markdown — Jawafdehi",
  },
  {
    path: "/openhouse",
    chrome: "app",
    titleKey: "nav.openHouse",
    descriptionKey: "searchCommand.descriptions.openHouse",
    keywords: ["open house", "discussion", "zoom", "session", "join", "meet"],
    icon: "MessagesSquare",
    sitemapTitle: "Jawafdehi Open House — Jawafdehi",
  },
  {
    path: "/saptahik",
    chrome: "app",
    titleKey: "nav.weeklySeries",
    descriptionKey: "searchCommand.descriptions.weeklySeries",
    keywords: ["weekly", "corruption", "series", "meeting", "zoom", "youtube", "live"],
    icon: "Newspaper",
    sitemapTitle: "Weekly Corruption Series — Jawafdehi",
  },
  {
    path: "/blog",
    chrome: "app",
    titleKey: "nav.blog",
    descriptionKey: "searchCommand.descriptions.blog",
    keywords: ["blog", "posts", "stories", "articles", "explainer"],
    icon: "Newspaper",
    sitemapTitle: "Blog — Jawafdehi",
  },
  {
    path: "/updates",
    chrome: "app",
    titleKey: "nav.updates",
    descriptionKey: "searchCommand.descriptions.updates",
    keywords: ["updates", "news", "posts", "what's new", "changelog", "release", "new features"],
    icon: "Newspaper",
    sitemapTitle: "Updates — Jawafdehi",
  },
  // Cases published in the last few weeks, by digest week. The shell and its
  // metadata are pre-rendered; the list is fetched in the browser.
  {
    path: "/new-cases",
    chrome: "app",
    titleKey: "newCases.meta.title",
    descriptionKey: "searchCommand.descriptions.newCases",
    keywords: ["new", "latest", "recent", "cases", "weekly", "digest", "rss", "atom", "feed", "नयाँ मुद्दा"],
    icon: "Newspaper",
    sitemapTitle: "New Cases — Jawafdehi",
  },
  {
    path: "/feedback",
    chrome: "app",
    titleKey: "searchCommand.pageTitles.feedback",
    descriptionKey: "searchCommand.descriptions.feedback",
    keywords: ["feedback", "bug", "suggestion"],
    icon: "MessageCircle",
    sitemapTitle: "Feedback — Jawafdehi",
  },
  {
    path: "/report",
    chrome: "app",
    titleKey: "searchCommand.pageTitles.report",
    descriptionKey: "searchCommand.descriptions.report",
    keywords: ["report", "tip", "whistleblower", "corruption", "submit", "anonymous", "उजुरी"],
    icon: "ShieldCheck",
    sitemapTitle: "Report a Case — Jawafdehi",
  },
  {
    path: "/privacy",
    chrome: "app",
    titleKey: "searchCommand.pageTitles.privacy",
    descriptionKey: "searchCommand.descriptions.privacy",
    keywords: ["privacy", "cookies", "data"],
    icon: "ShieldCheck",
    sitemapTitle: "Privacy Policy — Jawafdehi",
  },
  {
    path: "/terms",
    chrome: "app",
    titleKey: "searchCommand.pageTitles.terms",
    descriptionKey: "searchCommand.descriptions.terms",
    keywords: ["terms", "service", "rules"],
    icon: "FileText",
    sitemapTitle: "Terms of Service — Jawafdehi",
  },

  // Client-rendered only — no pre-render metadata. Detail pages get their share
  // metadata injected at the edge instead (see handleCaseMetaFallback in
  // worker.ts); redirects and auth-gated pages have nothing to index.
  { path: "/case/:id", chrome: "app" },
  // Public author profile. Client-rendered like the other detail pages.
  { path: "/author/:slug", chrome: "app" },
  // Entity record by IRI tail (multi-segment, e.g. organization/.../tu). The
  // legacy numeric sibling route `/entity/:id` was removed in 2026-10 along with
  // the records behind it; isEntityRecordTail in route-patterns.ts is what now
  // keeps a single-segment tail from falling into this splat.
  { path: "/entity/*", chrome: "app" },
  { path: "/material/*", chrome: "app" },
  { path: "/courtcase/*", chrome: "app" },
  // A case series: one affair's separate cases on one page. Rendered at the
  // edge like /case/:id (the `series` kind in worker/edge-cache.ts, purged by
  // the API on any series or member-case change), and listed in the sitemap
  // from the API's `series` section like the cases.
  { path: "/series/:slug", chrome: "app" },
  // Case hubs: published cases by office kind, charge or district
  // (lib/browse-hubs.ts). Rendered at the edge like the /search listings, and
  // listed in dist/sitemap-site.xml by scripts/sitemap.ts.
  { path: "/browse", chrome: "app" },
  // The district map (components/browse/DistrictMapPage), the shareable view
  // of the district hubs. Rendered at the edge like /browse/.
  { path: "/browse/district", chrome: "app" },
  { path: "/browse/:kind/:id", chrome: "app" },
  // The materials landing page. It carried no page
  // metadata until 2026-08-11, so it was filtered out of
  // PRE_RENDERED_STATIC_ROUTES below and never pre-rendered: a crawl or a share
  // got index.html's bare shell. Metadata in the component cannot fix that on its
  // own, because nothing runs the client render. Its old ?series= and ?q= views
  // now redirect into /search (see Materials.tsx).
  {
    path: "/materials",
    chrome: "app",
    titleKey: "materialsPage.heading",
    descriptionKey: "materialsPage.description",
    keywords: ["materials", "documents", "records", "projects", "publications", "government"],
    icon: "FileText",
    sitemapTitle: "Documents & Other Materials — Jawafdehi",
  },
  // Wagtail headless preview target.
  // The Wagtail headless preview target: an unsaved draft. previewSecurityHeaders()
  // in worker.ts already sends noindex for it alongside the CSP that scopes
  // framing to the CMS; this declares the same fact on the route itself so the
  // table is the one place that says which routes are not indexable.
  { path: "/updates/preview", chrome: "app", noindex: true },
  // One post per changelog entry (src/data/whats-new.ts), pre-rendered by
  // scripts/pre-render.ts from the entry list. Two segments, so it never
  // competes with /updates/:slug.
  { path: "/updates/product/:id", chrome: "app" },
  { path: "/updates/:slug", chrome: "app" },
  { path: "/blog/:slug", chrome: "app" },
  {
    path: "/data-quality",
    chrome: "app",
    titleKey: "dataQuality.title",
    descriptionKey: "dataQuality.intro",
    keywords: ["data quality", "coverage", "statistics", "open data", "completeness", "sources", "court cases"],
    icon: "ShieldCheck",
    sitemapTitle: "Data Quality & Coverage — Jawafdehi",
  },
  // Public lists (/lists/water/, /lists/evidence-for-lawmaking/): static data, rendered at the edge like the
  // homepage (worker.ts EDGE_STATIC_PAGES), so not pre-rendered here.
  { path: "/lists/water", chrome: "app" },
  { path: "/lists/evidence-for-lawmaking", chrome: "app" },
  { path: "/newsletter/confirmed", chrome: "app" },
  { path: "/newsletter/unsubscribe/:token", chrome: "app" },
  // Public comment on draft laws. Client-rendered (data changes as comments are
  // approved), so not in PRE_RENDERED_STATIC_ROUTES. The callback finishes the
  // public sign-in and is no page of its own.
  { path: "/consultations", chrome: "app" },
  { path: "/consultations/callback", chrome: "app", noindex: true },
  { path: "/consultations/:slug", chrome: "app" },
  // Jawafdehi's analysis of a draft, for the consultations that have one
  // (lib/consultations/analysis.ts). Client-rendered like the draft page.
  { path: "/consultations/:slug/jawafdehi-analysis", chrome: "app" },
  { path: "/consultations/:slug/issues", chrome: "app" },
  // Redirects to a canonical home: the entities directory folded into search,
  // /information duplicated /faq, and moderation moved under /admin.
  // /entities and /information redirect to PUBLIC pages; the Worker answers both
  // with a 301 so crawlers fold them into the target (a client-side <Navigate>
  // alone gave them a title-less 200 shell). /moderation is different: it
  // redirects into the admin, only on the client, so a crawler sees a 200 shell
  // and never follows it. It needs the noindex itself.
  { path: "/entities", chrome: "app" },
  { path: "/information", chrome: "app" },
  { path: "/moderation", chrome: "app", noindex: true },
  // The case and court-case browse pages folded into /search the same way
  // /entities did: every search lives on the one route. Kept as redirects, with
  // no page metadata, so old links and indexed URLs still land somewhere.
  { path: "/cases", chrome: "app" },
  { path: "/cases/page/:page", chrome: "app" },
  { path: "/courtcases", chrome: "app" },
  // Folded into Updates & News (?filter=product); the edge 301s it.
  { path: "/whats-new", chrome: "app" },
  // The "connect your AI" page moved to /ai; the edge 302s /mcp there.
  { path: "/mcp", chrome: "app" },
] as const satisfies readonly SiteRoute[];

// Every path the SPA will render, as a React Router pattern.
export type RoutePath = (typeof SITE_ROUTES)[number]["path"];

// The pre-rendered subset, in table order. scripts/pre-render.ts renders each of
// these to static HTML at build time; scripts/sitemap.ts and the search index
// read the same rows.
export const PRE_RENDERED_STATIC_ROUTES: readonly StaticSiteRoute[] =
  SITE_ROUTES.filter((route): route is Extract<typeof route, StaticSiteRoute> =>
    "sitemapTitle" in route,
  );

// Updates/news now live in the Wagtail CMS and are fetched at runtime, so there
// are no longer static per-article entries here. Build-time sitemap/prerender of
// individual articles should source these from the CMS API (`getArticles`).
export const UPDATE_ROUTE_ENTRIES: readonly UpdateRouteEntry[] = [];

export function shouldIncludeStaticRouteInSearch(route: StaticSiteRoute): boolean {
  return route.excludeFromSearch !== true;
}

export function shouldIncludeStaticRouteInSitemap(route: StaticSiteRoute): boolean {
  return route.excludeFromSitemap !== true;
}

export function staticRouteToSearchEntry(route: StaticSiteRoute): SearchIndexEntry {
  return {
    path: route.path,
    titleKey: route.titleKey,
    descriptionKey: route.descriptionKey,
    keywords: route.keywords,
    icon: route.icon,
    group: "pages",
  };
}

export function updateRouteToSearchEntry(update: UpdateRouteEntry): SearchIndexEntry {
  return {
    path: `/updates/${update.id}`,
    title: update.title,
    descriptionKey: "searchCommand.descriptions.updateDetail",
    keywords: ["updates", "news", "posts", update.id],
    icon: "Newspaper",
    group: "updates",
  };
}

export function buildFallbackSearchIndexEntries(): SearchIndexEntry[] {
  return [
    ...PRE_RENDERED_STATIC_ROUTES
      .filter(shouldIncludeStaticRouteInSearch)
      .map(staticRouteToSearchEntry),
    ...UPDATE_ROUTE_ENTRIES.map(updateRouteToSearchEntry),
  ];
}
