// SPDX-License-Identifier: Hippocratic-3.0
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { ArrowRight, X } from "@/components/icons";
import {
  HIRING_BANNER,
  dismissHiringBanner,
  hiringBannerDismissed,
  useHiringBannerActive,
} from "@/lib/hiring-banner";

/**
 * A slim hiring strip at the very top of the homepage, and only the homepage.
 *
 * It follows the retired launch bar (#393, removed in #400): amber `alert`
 * tokens, because a navy strip vanishes into the navy hero and crimson on navy
 * is 2.6:1; dark ink on amber passes AA. It sits in normal flow above the
 * social bar, so the sticky navbar scrolls it away and the hero's
 * `.hero-under-chrome` offset (measured against the chrome below it) still
 * holds.
 *
 * No layout shift: the strip is in the pre-rendered HTML, and a visitor who
 * dismissed it has `data-hiring-dismissed` set on <html> by index.html before
 * first paint, which CSS uses to hide it — so it never paints and then
 * collapses. The effect below then removes it from the tree.
 *
 * Phones get a shorter sentence (CSS, not JS, so the server and the client
 * render the same markup), which keeps it to two lines at 390px.
 */
export function HiringBanner() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const active = useHiringBannerActive();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    setDismissed(hiringBannerDismissed());
  }, []);

  if (pathname !== "/" || !active || dismissed) return null;

  const dismiss = () => {
    dismissHiringBanner();
    setDismissed(true);
  };

  return (
    <aside
      data-announcement="hiring"
      aria-label={t("hiringBanner.label")}
      className="hiring-banner relative z-[60] bg-alert text-alert-foreground"
    >
      <div className="layout-container flex items-center justify-center px-11 py-1.5 text-center sm:px-14">
        {/* leading-6: a snug line box clips Devanagari descenders at 14px. */}
        <p className="text-sm leading-6">
          <span className="hidden sm:inline">{t("hiringBanner.sentence")}</span>
          <span className="sm:hidden">{t("hiringBanner.sentenceShort")}</span>{" "}
          <Link
            to={HIRING_BANNER.href}
            className="group whitespace-nowrap font-semibold underline underline-offset-4 hover:text-alert-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-alert-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-alert"
          >
            {t("hiringBanner.cta")}
            <ArrowRight
              aria-hidden="true"
              className="ml-1 inline-block h-3.5 w-3.5 align-[-2px] transition-transform duration-200 group-hover:translate-x-0.5"
            />
          </Link>
        </p>

        {/* 40x40 painted, reaching 2px past each edge for a 44x44 tap target. */}
        <button
          type="button"
          onClick={dismiss}
          aria-label={t("hiringBanner.dismiss")}
          className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-alert-foreground/70 transition-colors hover:bg-alert-foreground/10 hover:text-alert-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-alert-foreground after:absolute after:-inset-[2px] after:content-[''] sm:right-2"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
