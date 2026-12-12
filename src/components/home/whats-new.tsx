import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { ArrowRight } from "@/components/icons";

/**
 * The hero's "what's new" pill: one short line pointing at the newest thing on
 * the site. Not a banner (the hiring strip already owns the top of the page)
 * and not a menu entry: a small "New" chip above the eyebrow, in the hero's
 * own navy, that a returning visitor notices and a new one can ignore.
 *
 * To feature something else, change WHATS_NEW and the home.whatsNew strings.
 * To take it down, set enabled to false. It is plain markup, so it is in the
 * pre-rendered homepage exactly as a browser shows it.
 *
 * Colours: the chip is white on --base-crimson (6:1), not --accent-on-dark,
 * which carries white text at only 3.4:1; the sentence is cream on navy.
 */
export const WHATS_NEW = {
  enabled: true,
  to: "/browse/district/",
} as const;

export function WhatsNew() {
  const { t } = useTranslation();
  if (!WHATS_NEW.enabled) return null;
  return (
    <Link
      to={WHATS_NEW.to}
      className="group mb-6 inline-flex max-w-full items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.06] py-1 pl-1 pr-3.5 text-sm text-primary-foreground transition-colors hover:border-white/30 hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
    >
      <span className="shrink-0 rounded-full bg-[hsl(var(--base-crimson))] px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-white">
        {t("home.whatsNew.badge")}
      </span>
      {/* leading-6: a snug line box clips Devanagari descenders at 14px. */}
      <span className="min-w-0 truncate leading-6">{t("home.whatsNew.text")}</span>
      <ArrowRight
        aria-hidden="true"
        className="size-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
      />
    </Link>
  );
}
