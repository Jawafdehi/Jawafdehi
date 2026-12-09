import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  HeartHandshake,
  Menu,
  ArrowUpRight,
  Plug,
  Search,
} from "@/components/icons";

import { AppSearchCommand } from "@/components/AppSearchCommand";
import { LanguageToggle } from "@/components/LanguageToggle";
import { MegaMenuPanel } from "@/components/nav/MegaMenuPanel";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { opensOnDarkHero } from "@/lib/dark-hero";
import { cn } from "@/lib/utils";
import { NRN_RESEARCH_URL, RESEARCH_URL } from "@/lib/external-links";

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" };

/** The bar's dropdown groups, each opening a mega-menu panel. */
type MenuGroup = "archive" | "research" | "about";

type NavItem = {
  key: string;
  label: string;
  to: string;
  exact?: boolean;
  /** A site of ours off this one, opened in a new tab (see MegaMenuItem). */
  external?: boolean;
};


const mobileNavLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex items-center gap-1.5 rounded-2xl px-4 py-3 text-[15px] transition-colors duration-200",
    isActive
      ? "bg-muted text-primary"
      : "text-primary/70 hover:bg-muted/60 hover:text-primary",
  );

// The primary links sit in ONE soft pill (the Frontify / AngelList header):
// 15px, regular, each a pill of its own inside it. The current page is a white
// pill on the grey track — the site's switcher language — instead of a crimson
// underline; crimson stays reserved for Donate. NAV_GROUP_* is the track.
const NAV_ITEM_CLASS =
  "relative inline-flex h-9 items-center justify-center rounded-full px-3.5 text-center text-[15px] font-normal text-primary/70 transition-colors duration-200 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const NAV_ACTIVE_CLASS = "bg-surface text-primary shadow-[0_1px_2px_rgba(14,31,59,0.08)]";
const NAV_ACTIVE_ON_DARK_CLASS = "bg-transparent text-primary-foreground shadow-none";
const NAV_GROUP_CLASS = "rounded-full bg-muted p-1";
// On the navy heroes the track and the pills have no fill at all: the bar is
// part of the hero, and the current page is told by its full-white text.
const NAV_GROUP_ON_DARK_CLASS = "bg-transparent";
// Icon buttons (search, menu) are bare glyphs: no border, no fill at rest.
const NAV_ICON_CLASS =
  "border-transparent bg-transparent shadow-none hover:translate-y-0 hover:border-transparent hover:bg-secondary/35 hover:shadow-none";
const NAV_ICON_ON_DARK_CLASS = "text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground";

export function Navbar() {
  const { t } = useTranslation();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  // The open mega-menu group, if any. Hover opens it after a short intent
  // delay and leaving the header closes it after a grace period, so a pointer
  // crossing the bar on its way somewhere does not flash the panel.
  const [menu, setMenu] = useState<MenuGroup | null>(null);
  const archiveOpen = menu === "archive";
  const researchOpen = menu === "research";
  const aboutOpen = menu === "about";
  const menuTimer = useRef<number | undefined>(undefined);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const schedule = useCallback((next: MenuGroup | null, delay: number) => {
    window.clearTimeout(menuTimer.current);
    menuTimer.current = window.setTimeout(() => setMenu(next), delay);
  }, []);
  const cancelClose = useCallback(() => window.clearTimeout(menuTimer.current), []);

  const navItems = useMemo<NavItem[]>(
    () => [
      { key: "home", label: t("nav.home"), to: "/", exact: true },
      { key: "volunteer", label: t("nav.volunteer"), to: "/volunteer/" },
      { key: "updates", label: t("nav.updates"), to: "/updates/" },
    ],
    [t],
  );

  // Unified public archive. Every search lives on /search (court cases, cases and
  // entities included, via ?type=), so the menu carries no per-type browse links.
  const archiveNavItems = useMemo<NavItem[]>(
    () => [
      { key: "search", label: t("nav.searchArchive", "Search archive"), to: "/search/", exact: true },
      { key: "materials", label: t("nav.materials", "Documents & other materials"), to: "/materials/" },
      { key: "mcp", label: t("nav.mcp", "Jawafdehi MCP"), to: "/ai/" },
    ],
    [t],
  );

  // Research is its own top-level group: each study lives on a site of its own,
  // so every entry here is external and opens in a new tab.
  const researchNavItems = useMemo<NavItem[]>(
    () => [
      { key: "researchNrn", label: t("nav.researchNrn", "Non Resident Nepalese"), to: NRN_RESEARCH_URL, external: true },
      { key: "researchCiaa", label: t("nav.researchCiaa", "CIAA"), to: RESEARCH_URL, external: true },
    ],
    [t],
  );

  // Feeds BOTH the desktop "हाम्रो बारेमा" dropdown and the mobile sheet, which
  // maps this same list — so an entry added here appears in both.
  const aboutNavItems = useMemo<NavItem[]>(
    () => [
      { key: "about", label: t("nav.about"), to: "/about/", exact: true },
      // Placed second rather than last: it is the only item in this group with
      // a live action behind it, and the one being shared with prospects.
      { key: "openhouse", label: t("nav.openHouse"), to: "/openhouse/" },
      { key: "process", label: t("nav.ourProcess"), to: "/our-process/" },
      { key: "commitment", label: t("nav.ourCommitment"), to: "/commitment/" },
      { key: "team", label: t("nav.team"), to: "/team/" },
      { key: "products", label: t("nav.products"), to: "/products/" },
      { key: "engineering", label: t("nav.engineering", "Engineering"), to: "/engineering/" },
      { key: "faq", label: t("nav.faq"), to: "/faq/" },
    ],
    [t],
  );

  const activeKey = useMemo(() => {
    // Compared without the trailing slash: the links are slash-terminated (the
    // canonical form) but a visitor can still arrive on either form.
    const path = location.pathname.replace(/(.)\/+$/, "$1");
    const sameAs = (to: string) => to.replace(/(.)\/+$/, "$1") === path;

    // Derived from aboutNavItems rather than a second hardcoded list of the
    // same paths: the two had to be edited together, so they would eventually
    // drift and the group's underline would go missing on a page inside it.
    if (aboutNavItems.some((item) => sameAs(item.to))) {
      return "about";
    }
    // Derived from archiveNavItems for the same reason as the group above —
    // and this list had already drifted: it was a copy of the menu's paths, so
    // /mcp went into the menu while the trigger stayed unmarked on that page. The
    // extra entries below are the ones with no menu item of their own: the
    // detail-page prefixes.
    if (
      archiveNavItems.some((item) => sameAs(item.to)) ||
      path.startsWith("/case/") ||
      path.startsWith("/material/") ||
      path.startsWith("/courtcase/")
    ) {
      return "archive";
    }

    return (
      navItems.find((item) => {
        const to = item.to.replace(/(.)\/+$/, "$1");
        return path === to || path.startsWith(`${to}/`);
      })?.key ?? null
    );
  }, [location.pathname, navItems, aboutNavItems, archiveNavItems]);

  // The home and MCP heroes are full-bleed navy stages, and at rest the header
  // is transparent directly on top of them — where the navy logo and nav text
  // would vanish. Every other page opens on a light surface. So the at-rest
  // header is light-on-dark on those routes only, and snaps back to the normal
  // navy-on-light treatment the moment it gains its opaque background.
  const overDarkHero =
    !isScrolled &&
    opensOnDarkHero(location.pathname, location.search);

  const [homeNavItem, ...secondaryNavItems] = navItems;

  useEffect(() => {
    const updateScrolled = () => {
      const nextScrolled = window.scrollY > 20;
      setIsScrolled((current) => (current === nextScrolled ? current : nextScrolled));
    };

    updateScrolled();
    window.addEventListener("scroll", updateScrolled, { passive: true });
    return () => window.removeEventListener("scroll", updateScrolled);
  }, []);

  useEffect(() => {
    setMenu(null);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (menu === null) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      triggerRefs.current[menu]?.focus();
      setMenu(null);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [menu]);

  useEffect(() => () => window.clearTimeout(menuTimer.current), []);

  const triggerProps = (group: MenuGroup) => ({
    ref: (el: HTMLButtonElement | null) => {
      triggerRefs.current[group] = el;
    },
    type: "button" as const,
    "aria-expanded": menu === group,
    "aria-controls": `nav-menu-${group}`,
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType === "mouse") schedule(group, menu === null ? 90 : 0);
    },
    onClick: () => {
      cancelClose();
      setMenu((open) => (open === group ? null : group));
    },
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
        event.preventDefault();
        cancelClose();
        setMenu(group);
      }
    },
  });
  const menuGroups: Record<MenuGroup, { label: string; items: NavItem[] }> = {
    archive: { label: t("nav.archive", "Archive"), items: archiveNavItems },
    research: { label: t("nav.research", "Research"), items: researchNavItems },
    about: { label: t("nav.about"), items: aboutNavItems },
  };
  // Moving onto a plain link in the bar closes any open panel.
  const closeOnEnter = () => schedule(null, 0);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsSearchOpen((open) => !open);
        return;
      }

      if (!isTyping && event.key === "/") {
        event.preventDefault();
        setIsSearchOpen(true);
      }
    };

    globalThis.window.addEventListener("keydown", onKeyDown);
    return () => globalThis.window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      {/* Transparent at rest, over the navy heroes; once scrolled, one solid
          white bar, with no line or shadow under it. It must be opaque, not
          glass: translucency without blur let the hero headline through as a
          sharp ghost, and a full-width backdrop-filter repaints on every scroll
          frame on the low-end phones this site is built for. */}
      <header
        className={cn(
          "sticky top-0 z-50 w-full transition-colors duration-200 ease-out",
          isScrolled
            ? "bg-background"
            : "bg-transparent",
        )}
        onPointerEnter={cancelClose}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") schedule(null, 160);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMenu(null);
        }}
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        >
          {t("nav.skipToContent")}
        </a>

        <div className="layout-container grid h-[76px] grid-cols-[1fr_auto] items-center gap-3 xl:grid-cols-[auto_1fr_auto]">
          <Link
            to="/"
            aria-label={t("nav.homeAria")}
            className={cn(
              "flex h-11 min-w-0 items-center justify-self-start rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            )}
          >
            {/* The wordmark in logo.svg is navy and disappears on the dark
                page. logo-dark.svg is the light-on-dark cut the Footer already
                uses over its navy panel — and the one the transparent header
                needs while it sits on the navy home hero. */}
            <img
              src="/assets/logo.svg"
              alt="Jawafdehi"
              className={cn(
                "block h-8 w-auto object-contain dark:hidden",
                overDarkHero && "hidden",
              )}
            />
            <img
              src="/assets/logo-dark.svg"
              alt=""
              aria-hidden="true"
              className={cn(
                "hidden h-8 w-auto object-contain dark:block",
                overDarkHero && "block",
              )}
            />
          </Link>

          <nav
            aria-label="Primary"
            className={cn(
              "relative hidden items-center gap-0.5 justify-self-center xl:flex",
              NAV_GROUP_CLASS,
              overDarkHero && NAV_GROUP_ON_DARK_CLASS,
            )}
          >

            {homeNavItem ? (
              <NavLink
                to={homeNavItem.to}
                end={homeNavItem.exact}
                onPointerEnter={closeOnEnter}
                className={({ isActive }) =>
                  cn(
                    NAV_ITEM_CLASS,
                    isActive && NAV_ACTIVE_CLASS,
                    overDarkHero && "text-primary-foreground/75 hover:text-primary-foreground",
                    overDarkHero && isActive && NAV_ACTIVE_ON_DARK_CLASS,
                  )
                }
              >
                {homeNavItem.label}
              </NavLink>
            ) : null}

            {/* Archive sits directly after Home: the public archive is what most
                visitors come for, so it leads and About closes the row. */}
            <button
              {...triggerProps("archive")}
              className={cn(
                cn(NAV_ITEM_CLASS, "gap-1"),
                (activeKey === "archive" || archiveOpen) && NAV_ACTIVE_CLASS,
                overDarkHero && "text-primary-foreground/75 hover:text-primary-foreground",
                overDarkHero && (activeKey === "archive" || archiveOpen) && NAV_ACTIVE_ON_DARK_CLASS,
              )}
            >
              {t("nav.archive", "Archive")}
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "h-3.5 w-3.5 opacity-60 transition-transform duration-200",
                  archiveOpen && "rotate-180",
                )}
              />
            </button>

            <button
              {...triggerProps("research")}
              className={cn(
                cn(NAV_ITEM_CLASS, "gap-1"),
                researchOpen && NAV_ACTIVE_CLASS,
                overDarkHero && "text-primary-foreground/75 hover:text-primary-foreground",
                overDarkHero && researchOpen && NAV_ACTIVE_ON_DARK_CLASS,
              )}
            >
              {t("nav.research", "Research")}
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "h-3.5 w-3.5 opacity-60 transition-transform duration-200",
                  researchOpen && "rotate-180",
                )}
              />
            </button>

            {secondaryNavItems.map((item) => (
              <NavLink
                key={item.key}
                to={item.to}
                end={item.exact}
                onPointerEnter={closeOnEnter}
                className={({ isActive }) =>
                  cn(
                    NAV_ITEM_CLASS,
                    isActive && NAV_ACTIVE_CLASS,
                    overDarkHero && "text-primary-foreground/75 hover:text-primary-foreground",
                    overDarkHero && isActive && NAV_ACTIVE_ON_DARK_CLASS,
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}

            <button
              {...triggerProps("about")}
              className={cn(
                cn(NAV_ITEM_CLASS, "gap-1"),
                (activeKey === "about" || aboutOpen) && NAV_ACTIVE_CLASS,
                overDarkHero && "text-primary-foreground/75 hover:text-primary-foreground",
                overDarkHero && (activeKey === "about" || aboutOpen) && NAV_ACTIVE_ON_DARK_CLASS,
              )}
            >
              {t("nav.about")}
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "h-3.5 w-3.5 opacity-60 transition-transform duration-200",
                  aboutOpen && "rotate-180",
                )}
              />
            </button>
          </nav>

          <div className="hidden items-center justify-end gap-2 justify-self-end xl:flex">
            <LanguageToggle quiet onDark={overDarkHero} />

            <Button
                variant="navIcon"
                size="icon"
                type="button"
                onClick={() => setIsSearchOpen(true)}
                aria-label={t("searchCommand.open")}
                title={t("searchCommand.open")}
                className={cn(NAV_ICON_CLASS, overDarkHero && NAV_ICON_ON_DARK_CLASS)}
              >
                <Search className="h-4 w-4" />
              </Button>

            {/* Both actions keep the width of their longer (Nepali) label, so
                switching language never slides the toggle and search along. */}
            <Button asChild variant="accent" className="min-w-[9rem] text-[15px]">
              <Link to="/donate/">
                <HeartHandshake aria-hidden="true" />
                {t("nav.donate")}
              </Link>
            </Button>

            {/* A soft white fill over the navy hero; solid navy once the header
                turns white, beside the crimson Donate. */}
            <Button
              asChild
              variant="ghost"
              className={cn(
                "min-w-[11.75rem] text-[15px] font-normal",
                overDarkHero
                  ? "bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/[0.16] hover:text-primary-foreground"
                  : "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground",
              )}
            >
              {/* Markets the MCP connector: the archive inside the reader's own AI tool. */}
              <Link to="/ai/">
                <Plug aria-hidden="true" />
                {t("header.connectYourAi")}
              </Link>
            </Button>
          </div>

          <div className="flex items-center gap-2 justify-self-end xl:hidden">
            <LanguageToggle quiet onDark={overDarkHero} />
            <Button
              variant="navIcon"
              size="navMenuIcon"
              type="button"
              onClick={() => setIsSearchOpen(true)}
              aria-label={t("searchCommand.open")}
              title={t("searchCommand.open")}
              className={cn(
                NAV_ICON_CLASS,
                overDarkHero && NAV_ICON_ON_DARK_CLASS,
              )}
            >
              <Search className="h-5 w-5" />
            </Button>
            <Sheet open={isOpen} onOpenChange={setIsOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="navIcon"
                  size="navMenuIcon"
                  className={cn(
                    NAV_ICON_CLASS,
                    overDarkHero && NAV_ICON_ON_DARK_CLASS,
                  )}
                >
                  <Menu className="h-5 w-5" />
                  <span className="sr-only">{t("nav.menu")}</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-full max-w-[320px] border-border/70 bg-background/95 p-5 backdrop-blur-[12px] sm:max-w-[390px]">
                <SheetHeader className="text-left">
                  <SheetTitle className="flex items-center gap-3 text-base">
                    <img
                      src="/assets/logo.svg"
                      alt="Jawafdehi"
                      className="block h-8 w-auto object-contain dark:hidden"
                    />
                    <img
                      src="/assets/logo-dark.svg"
                      alt=""
                      aria-hidden="true"
                      className="hidden h-8 w-auto object-contain dark:block"
                    />
                    {/* SheetTitle supplies the dialog's accessible name. In dark
                        the light logo is display:none (so its alt leaves the a11y
                        tree) and the dark one is aria-hidden, which would leave
                        the dialog unnamed. This carries the name in both themes. */}
                    <span className="sr-only">Jawafdehi</span>
                  </SheetTitle>
                </SheetHeader>

                <nav className="mt-8 flex flex-col gap-2">
                  {homeNavItem ? mobileLink(homeNavItem, () => setIsOpen(false)) : null}
                  {/* Same order and groups as the desktop row: Archive after
                      Home, About last, each a collapsed disclosure. */}
                  <MobileNavGroup
                    label={t("nav.archive", "Archive")}
                    items={archiveNavItems}
                    active={activeKey === "archive"}
                    onNavigate={() => setIsOpen(false)}
                  />
                  <MobileNavGroup
                    label={t("nav.research", "Research")}
                    items={researchNavItems}
                    active={false}
                    onNavigate={() => setIsOpen(false)}
                  />
                  {secondaryNavItems.map((item) => mobileLink(item, () => setIsOpen(false)))}
                  <MobileNavGroup
                    label={t("nav.about")}
                    items={aboutNavItems}
                    active={activeKey === "about"}
                    onNavigate={() => setIsOpen(false)}
                  />
                </nav>

                <div className="mt-8 grid gap-3">
                  {/* Highlighted as in the bar: crimson Donate, navy AI. */}
                  <Button
                    asChild
                    variant="accent"
                    size="navSheet"
                    onClick={() => setIsOpen(false)}
                  >
                    <Link to="/donate/">
                      <HeartHandshake aria-hidden="true" />
                      {t("nav.donate")}
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="primary"
                    size="navSheet"
                    onClick={() => setIsOpen(false)}
                  >
                    <Link to="/ai/">
                      <Plug aria-hidden="true" />
                      {t("header.connectYourAi")}
                    </Link>
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>

        {/* The open group's panel, desktop only: no scrim, and the bar keeps
            its own background, so opening a menu changes nothing but the panel. */}
        {menu !== null ? (
          <div className="hidden xl:block">
            <MegaMenuPanel
              key={menu}
              id={`nav-menu-${menu}`}
              label={menuGroups[menu].label}
              items={menuGroups[menu].items}
              activePath={location.pathname}
              onNavigate={() => setMenu(null)}
            />
          </div>
        ) : null}
      </header>
      <AppSearchCommand open={isSearchOpen} onOpenChange={setIsSearchOpen} />
    </>
  );
}

// One desktop menu group (Archive, Research, About) in the mobile sheet: a disclosure
// button over the same item list the bar's mega menu shows. Collapsed on every
// opening of the sheet (its content unmounts when closed). Disclosure pattern:
// aria-expanded on the button; the list is rendered only while open.
function MobileNavGroup({
  label,
  items,
  active,
  onNavigate,
}: Readonly<{
  label: string;
  items: NavItem[];
  active: boolean;
  onNavigate: () => void;
}>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={mobileNavLinkClass({ isActive: active })}
      >
        {label}
        <ChevronDown
          aria-hidden="true"
          className={cn("h-3.5 w-3.5 opacity-60", open && "rotate-180")}
        />
      </button>
      {open ? (
      <div className="ml-4 border-l pl-3">
        {items.map((item) => mobileLink(item, onNavigate))}
      </div>
      ) : null}
    </>
  );
}

// A link in the mobile sheet. NavLink leaves an absolute URL (Research) as a
// plain <a>, opened in a new tab like the bar's.
const mobileLink = (item: NavItem, onClick: () => void) => (
  <NavLink
    key={item.key}
    to={item.to}
    end={item.exact}
    {...(item.external && NEW_TAB)}
    className={mobileNavLinkClass}
    onClick={onClick}
  >
    {item.label}
    {item.external ? <ArrowUpRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> : null}
  </NavLink>
);
