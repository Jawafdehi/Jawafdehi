// SPDX-License-Identifier: Hippocratic-3.0
import { useSyncExternalStore } from "react";

/**
 * The homepage hiring strip (components/home/hiring-banner.tsx): one place for
 * the switch, the end date and the link.
 *
 * To take the strip down, set HIRING_BANNER.enabled to false, or set endsAt and
 * let it hide itself. Hiding is not deleting: once the role is filled, remove
 * the component, its i18n block and the pre-paint line in index.html too, so an
 * expired notice doesn't sit in the pre-rendered homepage.
 */
export const HIRING_BANNER = {
  enabled: true,
  // The opening has no deadline ("we review applications as they arrive"), so
  // no end date yet. An ISO instant, e.g. "2027-01-15T18:15:00Z".
  endsAt: null as string | null,
  href: "/updates/2026-11-18-legal-researcher-opening",
} as const;

/**
 * Per opening, so dismissing this one never hides the next announcement.
 * index.html reads the same key before first paint; keep the two in step
 * (tests/home/hiring-banner.test.tsx checks they match).
 */
export const HIRING_BANNER_DISMISSED_KEY = "jawafdehi.hiringBanner.2026-11-legal-researcher.dismissed";

/** Marks <html> before first paint, so a dismissed strip never flashes. */
export const HIRING_BANNER_DISMISSED_ATTR = "data-hiring-dismissed";

export function hiringBannerActive(now: number, config: { enabled: boolean; endsAt: string | null } = HIRING_BANNER): boolean {
  if (!config.enabled) return false;
  if (config.endsAt === null) return true;
  return now < Date.parse(config.endsAt);
}

// setTimeout's ceiling (~24.8 days); a later end just re-arms on the next tick.
const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * Notifies React once at the end date, so a homepage left open across it
 * drops the strip without a reload. Nothing to watch when there is no end date.
 */
export function subscribeHiringBannerEnd(
  onChange: () => void,
  config: { enabled: boolean; endsAt: string | null } = HIRING_BANNER,
): () => void {
  if (!config.enabled || config.endsAt === null) return () => {};
  const endsAt = Date.parse(config.endsAt);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    const wait = endsAt - Date.now();
    if (wait <= 0) return;
    timer = setTimeout(() => {
      onChange();
      arm();
    }, Math.min(wait + 50, MAX_TIMEOUT_MS));
  };
  arm();
  return () => clearTimeout(timer);
}

const subscribe = (onChange: () => void) => subscribeHiringBannerEnd(onChange);

/**
 * Deterministic on the server (always "active" unless switched off), real on
 * the client. The homepage is pre-rendered, so reading the clock during render
 * would bake one answer into the HTML; useSyncExternalStore reconciles it
 * during hydration instead of painting a stale strip and removing it later.
 */
export function useHiringBannerActive(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => hiringBannerActive(Date.now()),
    () => hiringBannerActive(Number.NEGATIVE_INFINITY),
  );
}

export function hiringBannerDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(HIRING_BANNER_DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
}

export function dismissHiringBanner(): void {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute(HIRING_BANNER_DISMISSED_ATTR, "");
  }
  try {
    window.localStorage.setItem(HIRING_BANNER_DISMISSED_KEY, "true");
  } catch {
    // Storage blocked: the strip still closes for this page view.
  }
}
