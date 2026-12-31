import { lazy, type ReactElement } from "react";
import { Route, Navigate } from "react-router-dom";
import { ClientOnly } from "@/components/ClientOnly";
import { PortalRedirect } from "@/components/PortalRedirect";
import { lazyChunk } from "@/lib/chunk-reload";
import { SITE_ROUTES, type RouteChrome, type RoutePath } from "@/data/site-routes";

// Eagerly imported pages.
//
// Split policy: this app has NO runtime SSR — HTML is produced at BUILD TIME by
// scripts/pre-render.ts (the Cloudflare Worker only serves static assets + a SPA
// fallback). React 18's renderToString does NOT await React.lazy/Suspense, so a
// lazily-imported page would pre-render as the "Loading…" fallback, shipping
// empty HTML + wrong Helmet meta for that route. Therefore every PRE-RENDERED
// route (see PRE_RENDERED_STATIC_ROUTES in src/data/site-routes.ts, plus the
// dynamic /cases/page/:page and /updates/:slug routes) MUST stay eager. Record
// pages rendered at the edge (worker.ts, "Edge SSR") are not bound by this: the
// edge render waits for every Suspense boundary.
// Routes NOT pre-rendered are client-rendered regardless, so they are lazy()
// below to keep them out of the public entry chunk.
//
// This list used to name /case/:id too. It is not pre-rendered: pre-render.ts
// main() walks the static routes, the case browse pages and the update slugs,
// and nothing else — case and entity pages are rendered at the edge. /case/:id
// stays eager on first-paint grounds rather than pre-render ones, since it is
// the most directly-linked page on the site.
// tests/ssr/prerendered-routes-eager.test.ts enforces the eager half of this,
// for the dynamic routes as well as the static ones.
import Index from "./pages/Index";
import About from "./pages/About";
import Commitment from "./pages/Commitment";
// Pre-rendered, so it must stay eager — see the split policy above.
import PressKit from "./pages/PressKit";
import OurProcess from "./pages/OurProcess";
import OurTeam from "./pages/OurTeam";
import Volunteer from "./pages/Volunteer";
import OurProducts from "./pages/OurProducts";
import EngineeringPage from "./pages/EngineeringPage";
// Pre-rendered, so it must stay eager — see the split policy above.
import Ai from "./pages/Ai";
import { McpRedirect } from "@/components/McpRedirect";
// Pre-rendered, so it must stay eager — see the split policy above.
import Likhit from "./pages/Likhit";
import WeeklyMeetings from "./pages/WeeklyMeetings";
import OpenHouse from "./pages/OpenHouse";
import FaqPage from "./pages/FaqPage";
import CaseDetail from "./pages/CaseDetail";
import Feedback from "./pages/Feedback";
import ReportCase from "./pages/ReportCase";
import Updates from "./pages/Updates";
// Pre-rendered, so it must stay eager — see the split policy above.
import NewCases from "./pages/NewCases";
// Pre-rendered, so it must stay eager — see the split policy above.
import Blog from "./pages/Blog";
import UpdateDetail from "./pages/UpdateDetail";
// Pre-rendered (one page per changelog entry), so it must stay eager.
import WhatsNewPost from "./pages/WhatsNewPost";
import Privacy from "./pages/Privacy";
import TermsOfService from "./pages/TermsOfService";
import ArchiveSearch from "./pages/ArchiveSearch";
// /materials is pre-rendered, so the policy above makes it eager. It is only
// the landing page now: its old ?series= and ?q= views redirect into /search.
import Materials from "./pages/Materials";
import { ArchiveRedirect } from "@/components/ArchiveRedirect";
import { WhatsNewRedirect } from "@/components/WhatsNewRedirect";
// /donate, /donate/success and /donate/cancel ARE in PRE_RENDERED_STATIC_ROUTES,
// so per the policy above they must be eager. They were lazy() until 2026-08-11
// and pre-rendered to exactly what that policy predicts: an empty <title> and no
// og: tags at all. tests/ssr/prerendered-routes-eager.test.ts now enforces the
// rule so the two lists cannot silently drift apart again.
import Donate from "./pages/Donate";
import PaymentSuccess from "./pages/PaymentSuccess";
import PaymentCancelled from "./pages/PaymentCancelled";
// /entity/* was pre-rendered at build time for a while, and was lazy() when that
// started — it shipped 1,544 pages of Suspense fallback with an empty <title>.
// It is rendered at the edge now (which waits for lazy chunks), so eager is no
// longer REQUIRED here; it stays eager on the same first-paint grounds as
// /case/:id.
import EntityRecordProfile from "./pages/EntityRecordProfile";
// Pre-rendered, so it must stay eager — see the split policy above. Its charts
// are what made it lazy before: they now load through `lazyChart`
// (src/components/charts/lazy.tsx), so this import adds the page's text and
// tables to the initial payload, not recharts.
import DataQuality from "./pages/DataQuality";

// Lazily imported pages. These routes are not pre-rendered, so client-side code
// splitting costs nothing at SEO/first-paint time and shrinks the entry chunk.
const DocumentPreviewPage = lazy(lazyChunk(() => import("./pages/DocumentPreviewPage"), (m) => m.default));
const VolunteerApply = lazy(lazyChunk(() => import("./pages/VolunteerApply"), (m) => m.default));
// /author/:slug is NOT pre-rendered (scripts/pre-render.ts emits the static
// routes, the case browse pages and the update slugs — no author pages), so per
// the split policy above it is safe and free to lazy-load. It was eager by
// association with the other detail pages.
const AuthorProfile = lazy(lazyChunk(() => import("./pages/AuthorProfile"), (m) => m.default));
const MaterialProfile = lazy(lazyChunk(() => import("./pages/MaterialProfile"), (m) => m.default));
const CourtCaseProfile = lazy(lazyChunk(() => import("./pages/CourtCaseProfile"), (m) => m.default));
// /series/:slug is edge-rendered, not pre-rendered, so lazy is free: the
// Worker's renderToReadableStream waits for the chunk, as for /material/*.
const SeriesDetail = lazy(lazyChunk(() => import("./pages/SeriesDetail"), (m) => m.default));
// /browse/* (case hubs) is edge-rendered, not pre-rendered, so lazy like /series.
const BrowseHub = lazy(lazyChunk(() => import("./pages/BrowseHub"), (m) => m.default));
const UpdatePreview = lazy(lazyChunk(() => import("./pages/UpdatePreview"), (m) => m.default));
const EmbedCaseCard = lazy(lazyChunk(() => import("./pages/EmbedCaseCard"), (m) => m.default));
const NewsletterUnsubscribe = lazy(lazyChunk(() => import("./pages/NewsletterUnsubscribe"), (m) => m.default));
const NewsletterConfirmed = lazy(lazyChunk(() => import("./pages/NewsletterConfirmed"), (m) => m.default));
// Public consultation on draft laws: client-rendered, so lazy (see the split
// policy). One boundary for every /consultations route; see ConsultationsPage.
const ConsultationsPage = lazy(lazyChunk(() => import("./pages/ConsultationsPage"), (m) => m.default));

// The /admin/* subtree — admin CRUD forms and casework pages — lives behind this
// single lazy boundary. /admin is auth-gated and never pre-rendered, so none of it
// belongs in the public entry chunk. Measured: AdminApp is 1.17 MB raw / 379 KB
// gzip and is correctly absent from the initial payload.
//
// ⚠️ ONE EXCEPTION, and it is not this boundary's fault: `oidc-client-ts`
// (121 KB raw / 23 KB gzip) IS in the public entry chunk. It arrives via
// `src/services/http.ts`, which statically imports `getAccessToken` from
// `./oidc` so the shared axios interceptor can attach a bearer token to EVERY
// request — including the anonymous ones on public pages. So the library is
// pulled in by the data layer, not by /admin. This comment used to claim the
// OIDC client was behind this boundary; it was not, and the bundle said so.
// Deferring it means splitting `services/oidc.ts` into a thin token reader plus a
// lazily-imported UserManager, and checking localStorage for a session before
// loading the library at all — see docs/testing/bundle-and-code-splitting.md.
// Rendered at the edge, which waits for lazy chunks; keeps its data file out of the entry bundle.
const WaterList = lazy(lazyChunk(() => import("./pages/lists/WaterList"), (m) => m.default));
const EvidenceForLawmaking = lazy(lazyChunk(() => import("./pages/lists/EvidenceForLawmaking"), (m) => m.default));
const AdminApp = lazy(lazyChunk(() => import("./AdminApp"), (m) => m.default));

// What to render for each path in SITE_ROUTES.
//
// Typing this as a total Record over RoutePath is what keeps the table and the
// app in step: add a path to SITE_ROUTES and this object fails to compile until
// it has an element; remove one and the leftover key fails too. That is a
// stronger guarantee than the test that used to parse App.tsx's JSX looking for
// `<Route path>` strings, and it fires in the editor rather than in CI.
export const ROUTE_ELEMENTS: Record<RoutePath, ReactElement> = {
  "/embed/case/:id": <EmbedCaseCard />,
  "/document-viewer": <DocumentPreviewPage />,
  // Unified admin panel — the whole subtree is lazy-loaded and wrapped in
  // <ClientOnly> so the OIDC UserManager is only constructed on the client after
  // hydration. Auth (OIDC + an internal role) is gated inside AdminApp.
  "/admin/*": (
    <ClientOnly>
      <AdminApp />
    </ClientOnly>
  ),
  "/portal/*": <PortalRedirect />,

  "/": <Index />,
  "/case/:id": <CaseDetail />,
  "/search": <ArchiveSearch />,
  "/materials": <Materials />,
  "/author/:slug": <AuthorProfile />,
  "/entity/*": <EntityRecordProfile />,
  "/material/*": <MaterialProfile />,
  "/courtcase/*": <CourtCaseProfile />,
  "/series/:slug": <SeriesDetail />,
  "/browse": <BrowseHub />,
  "/browse/district": <BrowseHub />,
  "/browse/:kind/:id": <BrowseHub />,
  "/feedback": <Feedback />,
  "/report": <ReportCase />,
  "/openhouse": <OpenHouse />,
  "/blog": <Blog />,
  "/updates": <Updates />,
  "/new-cases": <NewCases />,
  "/updates/preview": <UpdatePreview />,
  "/updates/product/:id": <WhatsNewPost />,
  "/updates/:slug": <UpdateDetail />,
  "/blog/:slug": <UpdateDetail />,
  "/faq": <FaqPage />,
  "/about": <About />,
  "/commitment": <Commitment />,
  "/press-kit": <PressKit />,
  "/data-quality": <DataQuality />,
  "/lists/water": <WaterList />,
  "/lists/evidence-for-lawmaking": <EvidenceForLawmaking />,
  "/our-process": <OurProcess />,
  "/team": <OurTeam />,
  "/volunteer": <Volunteer />,
  "/volunteer/apply": <VolunteerApply />,
  "/donate": <Donate />,
  "/products": <OurProducts />,
  // Engineering section: one row per page in src/content/engineering/pages.ts.
  "/engineering": <EngineeringPage slug="overview" />,
  "/engineering/ai-safety": <EngineeringPage slug="ai-safety" />,
  "/ai": <Ai />,
  // Moved to /ai; the edge answers /mcp with a 302 (worker.ts).
  "/mcp": <McpRedirect />,
  // Folded into Updates & News: the changelog is its "Product updates" filter.
  "/whats-new": <WhatsNewRedirect />,
  "/likhit": <Likhit />,
  "/saptahik": <WeeklyMeetings />,
  "/privacy": <Privacy />,
  "/terms": <TermsOfService />,
  "/newsletter/confirmed": <NewsletterConfirmed />,
  "/newsletter/unsubscribe/:token": <NewsletterUnsubscribe />,
  "/consultations": <ConsultationsPage view="list" />,
  "/consultations/callback": <ConsultationsPage view="callback" />,
  "/consultations/:slug": <ConsultationsPage view="detail" />,
  "/consultations/:slug/jawafdehi-analysis": <ConsultationsPage view="analysis" />,
  "/consultations/:slug/issues": <ConsultationsPage view="issues" />,
  "/donate/cancel": <PaymentCancelled />,
  "/donate/success": <PaymentSuccess />,

  // Redirects to a canonical home.
  "/entities": <ArchiveRedirect type="entity" />,
  "/information": <Navigate to="/faq/" replace />,
  "/moderation": <Navigate to="/admin/moderation" replace />,
  // The case and court-case browse pages folded into /search.
  "/cases": <ArchiveRedirect type="case" />,
  "/cases/page/:page": <ArchiveRedirect type="case" />,
  "/courtcases": <ArchiveRedirect type="courtcase" />,
};

/** The <Route> elements for one chrome, in table order. */
export const routesWithChrome = (chrome: RouteChrome) =>
  SITE_ROUTES.filter((route) => route.chrome === chrome).map((route) => (
    <Route key={route.path} path={route.path} element={ROUTE_ELEMENTS[route.path]} />
  ));
