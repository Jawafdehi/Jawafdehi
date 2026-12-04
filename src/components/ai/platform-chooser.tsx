// "Choose a platform" on /ai: one large tile per AI platform, each opening
// that platform's own setup below the grid (or, for our own chat, the chat
// itself). Platforms with no working path say so on the tile; nothing here
// invents steps (the rules are in lib/ai-platforms.ts).
import { useEffect, useId, useRef, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import { ArrowUpRight } from "@/components/icons";
import { ClientSteps } from "@/components/mcp/connect-panel";
import { PlatformLogo } from "@/components/ai/platform-logo";
import { AI_PLATFORMS, AI_PLAYLIST_URL, selectedPlatform, type AiPlatform } from "@/lib/ai-platforms";
import { LiteYouTube } from "@/components/ui/lite-youtube";
import { cn } from "@/lib/utils";

const tileClass =
  "group flex min-h-[9.5rem] w-full flex-col items-start justify-between gap-4 rounded-[22px] border p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:min-h-[11rem] md:p-6";

export function PlatformChooser() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const selected = selectedPlatform(params.get("platform"));
  const panelId = useId();

  const choose = (platform: AiPlatform) => {
    const next = new URLSearchParams(params);
    if (selected?.key === platform.key) next.delete("platform");
    else next.set("platform", platform.key);
    // keepScroll: ScrollToTop otherwise resets to the top on every search
    // change; the effect below scrolls to the setup instead.
    setParams(next, { replace: true, preventScrollReset: true, state: { keepScroll: true } });
  };

  // Whenever a platform is selected (a tile click, or a direct load of
  // /ai/?platform=X), bring its setup into view and move focus to its heading.
  // After a frame, so it runs after ScrollToTop's reset on first load.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const selectedKey = selected?.key;
  useEffect(() => {
    if (!selectedKey) return;
    const frame = requestAnimationFrame(() => {
      const heading = headingRef.current;
      if (!heading) return;
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      heading.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      heading.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedKey]);

  return (
    <section id="choose" aria-labelledby="choose-title" className="scroll-mt-24 pt-12 md:pt-16">
      <div className="layout-container">
        <h2 id="choose-title" className="font-home-section-title text-primary">
          {t("ai.choose.title")}
        </h2>
        <p className="mt-3 max-w-2xl text-lg leading-8 text-foreground/75">{t("ai.choose.lead")}</p>

        <ul className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          {AI_PLATFORMS.map((platform) => {
            const name = t(`ai.platforms.${platform.key}.name`);
            const where = t(`ai.platforms.${platform.key}.where`);
            const status = t(`ai.status.${platform.status}`);
            const isSelected = selected?.key === platform.key;
            const body = (
              <>
                <PlatformLogo logo={platform.logo} className="text-foreground" />
                <span className="flex w-full flex-col gap-1">
                  <span className="text-lg leading-6 text-primary md:text-xl">{name}</span>{" "}
                  <span className="text-sm leading-5 text-muted-foreground">{where}</span>{" "}
                  <span
                    className={cn(
                      "mt-2 inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-xs leading-5",
                      platform.status === "notYet"
                        ? "bg-muted text-muted-foreground"
                        : "bg-primary-surface/10 text-primary",
                    )}
                  >
                    {status}
                    {platform.status === "open" ? <ArrowUpRight aria-hidden="true" className="h-3 w-3" /> : null}
                  </span>
                </span>
              </>
            );
            return (
              <li key={platform.key}>
                {platform.status === "open" ? (
                  <a
                    href={platform.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(tileClass, "border-border/70 bg-surface hover:border-primary/40")}
                  >
                    {body}
                  </a>
                ) : (
                  <button
                    type="button"
                    aria-expanded={isSelected}
                    aria-controls={panelId}
                    onClick={() => choose(platform)}
                    className={cn(
                      tileClass,
                      isSelected
                        ? "border-primary bg-surface ring-1 ring-primary"
                        : "border-border/70 bg-surface hover:border-primary/40",
                    )}
                  >
                    {body}
                  </button>
                )}
              </li>
            );
          })}
        </ul>

        <div id={panelId} aria-live="polite">
          {selected ? <PlatformPanel platform={selected} headingRef={headingRef} /> : null}
        </div>

        <p className="mt-6 max-w-3xl text-xs leading-5 text-muted-foreground">{t("ai.trademarks")}</p>
      </div>
    </section>
  );
}

function PlatformPanel({
  platform,
  headingRef,
}: Readonly<{ platform: AiPlatform; headingRef: Ref<HTMLHeadingElement> }>) {
  const { t } = useTranslation();
  const name = t(`ai.platforms.${platform.key}.name`);
  return (
    <div
      role="region"
      aria-label={t("ai.panelLabel", { name })}
      className="mt-6 rounded-[28px] border border-border/70 bg-surface p-6 md:p-10"
    >
      <h3
        ref={headingRef}
        tabIndex={-1}
        className="flex scroll-mt-28 items-center gap-3 text-2xl text-primary focus:outline-none"
      >
        <PlatformLogo logo={platform.logo} className="h-8 w-8 text-foreground" />
        {name}
      </h3>
      {platform.video ? (
        <div className="mt-6 max-w-3xl">
          <LiteYouTube
            key={platform.video.id}
            id={platform.video.id}
            vertical={platform.video.vertical}
            title={t(`ai.videos.${platform.video.key}`)}
            playLabel={t("ai.videos.play", { title: t(`ai.videos.${platform.video.key}`) })}
          />
          <p className="mt-3 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            <span>{t("ai.videos.length", { length: t(`ai.videos.${platform.video.key}Length`) })}</span>
            <span aria-hidden="true">·</span>
            <a
              href={AI_PLAYLIST_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t("ai.videos.all")}
              <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
            </a>
          </p>
        </div>
      ) : null}
      {platform.status === "steps" && platform.client ? (
        <div className="mt-8">
          <ClientSteps client={platform.client} />
        </div>
      ) : (
        <div className="mt-6 max-w-3xl space-y-4 text-lg leading-8 text-foreground">
          {(t(`ai.platforms.${platform.key}.body`, { returnObjects: true }) as string[]).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
    </div>
  );
}
