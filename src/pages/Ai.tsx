// /ai, "connect your AI" (it replaced /mcp, which now redirects here). The
// headline, then straight to the choice a reader came for: one large tile per
// AI platform (components/ai/platform-chooser.tsx). The explainer sections of
// the old /mcp page (the problem, what's inside, examples) follow below it.
// It keeps the MCP page's design: the grain shader, warmer than the home
// page's diamond field.
import { ArrowLeft } from "@/components/icons";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { ShaderBackdrop } from "@/components/brand-shaders/shader-backdrop";
import { PlatformChooser } from "@/components/ai/platform-chooser";
import { ConnectPanel } from "@/components/mcp/connect-panel";
import { McpAccess, McpDemo, McpInside, McpOverview, McpPilot, McpQuestions, McpSkill } from "@/components/mcp/mcp-sections";
import { WhatsNewSection } from "@/components/whats-new/whats-new-section";
import { Seo } from "@/components/Seo";
import { pageCard } from "@/utils/page-cards";
import { Reveal } from "@/components/ui/reveal";
import { SITE_NAME, SITE_URL } from "@/utils/seo";

const Ai = () => {
  const { t, i18n } = useTranslation();

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Seo
        title={`${t("mcp.meta.title")} | ${SITE_NAME}`}
        description={t("mcp.meta.description")}
        canonicalUrl={`${SITE_URL}/ai/`}
        {...pageCard("mcp")}
        language={i18n.language}
      />

      <main id="main-content" className="flex-1">
        <McpHero />
        <PlatformChooser />

        {/* Developer tools: the terminal and IDE clients, which need no tile of
            their own on a page for readers. */}
        <section id="clients" className="scroll-mt-24 pt-16 md:pt-24">
          <div className="layout-container">
            <div className="rounded-[28px] border border-border/70 bg-surface p-6 md:p-10">
              <Reveal>
                <h2 className="font-home-section-title text-primary">{t("ai.developers.title")}</h2>
              </Reveal>
              <ConnectPanel clients={["claudeCode", "codex"]} />
            </div>
          </div>
        </section>

        <McpOverview />
        <McpInside />
        <McpDemo />
        <McpQuestions />

        <McpAccess />
        <McpSkill />
        <McpPilot />
        <WhatsNewSection id="mcp-updates" heading={t("whatsNew.mcpHeading")} tag="mcp" />
        <div className="pb-16 md:pb-24" />
      </main>
    </div>
  );
};

function McpHero() {
  const { t } = useTranslation();

  return (
    <section id="ai-hero" className="relative isolate hero-under-chrome overflow-hidden bg-primary-surface">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <ShaderBackdrop design="grain" />
        {/* Navy pooled behind the copy column, so it reads over any frame. */}
        <div className="absolute inset-0 bg-[linear-gradient(90deg,hsl(var(--primary-surface)/0.85)_0%,hsl(var(--primary-surface)/0.4)_45%,transparent_70%)]" />
      </div>

      <div className="layout-container flex flex-col justify-center pb-14 pt-10 md:pb-20">
        <Link
          to="/"
          className="group inline-flex min-h-6 w-fit items-center gap-2.5 rounded text-sm text-primary-foreground/70 transition-colors hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground/60 focus-visible:ring-offset-4 focus-visible:ring-offset-primary-surface"
        >
          <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-1" aria-hidden="true" />
          {t("mcp.hero.back")}
        </Link>

        <h1 className="font-home-display mt-10 max-w-[19ch] text-[clamp(2.6rem,6vw,5.25rem)] text-primary-foreground">
          {t("mcp.hero.title")}
        </h1>
        <p className="mt-6 max-w-2xl text-xl leading-8 text-primary-foreground/80 md:text-2xl md:leading-9">{t("mcp.hero.description")}</p>
      </div>
    </section>
  );
}

export default Ai;
