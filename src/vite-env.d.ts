/// <reference types="vite/client" />

interface ImportMetaEnv {
  // Origin of the consolidated Jawafdehi API (serves /api/*). Same-origin when unset.
  readonly VITE_JAWAFDEHI_API_BASE_URL?: string;
  // OIDC auth provider config for the portal SPA.
  readonly VITE_OIDC_AUTHORITY?: string;
  readonly VITE_OIDC_CLIENT_ID?: string;
  readonly VITE_OIDC_AUDIENCE?: string;
  readonly VITE_OIDC_ORG_ID?: string;
  /** Public-project SPA client for commenting on consultations (any Google account). */
  readonly VITE_PUBLIC_OIDC_CLIENT_ID?: string;
  // DEV-ONLY: enables the username/password login form ("true"/"false").
  readonly VITE_DEV_AUTH?: string;
  readonly VITE_SENTRY_DSN?: string;
  /** "true" for the closed-system image: no telemetry, no comments, nothing from outside. */
  readonly VITE_CLOSED_SITE?: string;
  /** "true" for a build without files: documents and photos say they are not available here. */
  readonly VITE_NO_FILES?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface ViewTransition {
  readonly finished: Promise<void>;
  readonly ready: Promise<void>;
  readonly updateCallbackDone: Promise<void>;
  skipTransition(): void;
}

interface Document {
  startViewTransition?(callback?: () => Promise<void> | void): ViewTransition;
}
