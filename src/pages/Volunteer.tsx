import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { readVerification } from "@/components/volunteer-apply/verification";
import { Seo } from "@/components/Seo";
import { lazyChunk } from "@/lib/chunk-reload";
import { pageCard } from "@/utils/page-cards";
import { ShaderBackdrop } from "@/components/brand-shaders/shader-backdrop";
import { LightHero } from "@/components/ui/light-hero";
import { Panel } from "@/components/ui/panel";
import { BriefcaseBusiness, GraduationCap, Laptop, Scale, type IconComponent } from "@/components/icons";
import { JAWAFDEHI_EMAIL } from "@/config/constants";
import { SITE_URL } from "@/utils/seo";

const WHATSAPP_URL = "https://wa.me/9779768630501";
const WHATSAPP_DISPLAY = "+977 976-8630501";

type VolunteerProfile = {
  icon: IconComponent;
  titleKey: string;
  descKey: string;
};

const getProfiles = (): VolunteerProfile[] => [
  {
    icon: GraduationCap,
    titleKey: "volunteer.profiles.students.title",
    descKey: "volunteer.profiles.students.desc",
  },
  {
    icon: Laptop,
    titleKey: "volunteer.profiles.technologyEnthusiasts.title",
    descKey: "volunteer.profiles.technologyEnthusiasts.desc",
  },
  {
    icon: BriefcaseBusiness,
    titleKey: "volunteer.profiles.workingProfessionals.title",
    descKey: "volunteer.profiles.workingProfessionals.desc",
  },
  {
    icon: Scale,
    titleKey: "volunteer.profiles.legalProfessionals.title",
    descKey: "volunteer.profiles.legalProfessionals.desc",
  },
];

const VerifyEmailDialog = lazy(
  lazyChunk(() => import("@/components/volunteer-apply/email-verify"), (m) => m.VerifyEmailDialog),
);

const Volunteer = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [verifying, setVerifying] = useState(() => params.get("apply") === "1" && !readVerification());

  const startApplication = () => {
    if (readVerification()) navigate("/volunteer/apply/");
    else setVerifying(true);
  };
  const closeVerify = () => {
    setVerifying(false);
    if (params.has("apply")) {
      params.delete("apply");
      setParams(params, { replace: true });
    }
  };
  const { t } = useTranslation();
  const profiles = getProfiles();
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Seo
        title="Volunteer with Us — Jawafdehi"
        description="Join Jawafdehi as a volunteer. Help build Nepal's digital archive of public accountability — as a researcher, engineer, journalist, or translator."
        canonicalUrl={`${SITE_URL}/volunteer/`}
        {...pageCard("volunteer")}
      />

      <main id="main-content" className="flex-1">
        <LightHero
          id="volunteer-hero"
          // Static SVG (CSS-animated inside the file), so it costs the initial JS nothing.
          art={<img src="/volunteer-community.svg" alt="" className="h-full w-full object-contain" />}
          eyebrow={t("volunteer.hero.eyebrow")}
          title={
            <>
              {t("volunteer.hero.helpBuild")}{" "}
              <span className="text-accent">{t("volunteer.hero.permanentAccountability")}</span>{" "}
              {t("volunteer.hero.record")}
            </>
          }
          description={t("volunteer.hero.description")}
          actions={
            <button
              type="button"
              onClick={startApplication}
              className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-primary-surface px-8 text-lg text-primary-foreground transition-[transform,background-color] duration-150 ease-out hover:bg-primary-surface/90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:active:scale-100 sm:w-auto"
            >
              {t("volunteer.hero.apply")}
            </button>
          }
        >
          <p className="mt-6 text-base leading-7 text-muted-foreground">
            <span className="font-medium text-primary">{t("volunteer.hero.questions")}</span>{" "}
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-sm text-primary underline underline-offset-4 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              WhatsApp {WHATSAPP_DISPLAY}
            </a>
            <span aria-hidden="true"> · </span>
            <a
              href={`mailto:${JAWAFDEHI_EMAIL}`}
              className="rounded-sm text-primary underline underline-offset-4 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {JAWAFDEHI_EMAIL}
            </a>
          </p>
        </LightHero>

        {/* Who we're looking for: four grey panels, the icon in a white disc. */}
        <section id="who-we-need" aria-labelledby="who-we-need-title" className="pt-8 md:pt-12">
          <div className="layout-container">
            <h2 id="who-we-need-title" className="font-home-section-title text-primary">
              {t("volunteer.whoCanJoin.title")}
            </h2>
            <p className="mt-4 max-w-2xl text-lg leading-8 text-muted-foreground">
              {t("volunteer.whoCanJoin.description")}
            </p>
            <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {profiles.map(({ icon: Icon, titleKey, descKey }) => (
                <li key={titleKey}>
                  <Panel className="min-h-[14rem]">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface text-primary">
                      <Icon aria-hidden="true" className="h-5 w-5" strokeWidth={1.6} />
                    </span>
                    <h3 className="mt-auto pt-8 text-xl font-normal leading-snug text-primary">{t(titleKey)}</h3>
                    <p className="mt-2 text-[15px] leading-6 text-muted-foreground">{t(descKey)}</p>
                  </Panel>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* The global community, as one navy band. */}
        <section aria-labelledby="global-community-title" className="pt-16 md:pt-24">
          <div className="layout-container">
            <div className="relative isolate overflow-hidden rounded-[28px] bg-primary-surface px-6 py-12 md:px-12 md:py-16">
              <div
                aria-hidden="true"
                className="absolute inset-0 -z-10 [mask-image:linear-gradient(to_left,#000_20%,transparent_75%)]"
              >
                <ShaderBackdrop design="lines" />
              </div>
              <p className="font-eyebrow text-sm text-[hsl(var(--accent-on-dark))]">
                {t("volunteer.globalCommunity.eyebrow")}
              </p>
              <h2
                id="global-community-title"
                className="font-home-display mt-4 max-w-2xl text-3xl leading-tight text-primary-foreground md:text-4xl"
              >
                {t("volunteer.globalCommunity.title")}
              </h2>
              <p className="mt-4 max-w-2xl text-lg leading-8 text-primary-foreground/75">
                {t("volunteer.globalCommunity.description")}
              </p>
            </div>
          </div>
        </section>
      </main>
      {verifying ? (
        <Suspense fallback={null}>
          <VerifyEmailDialog
            open
            onOpenChange={(open) => (open ? undefined : closeVerify())}
            onVerified={() => {
              closeVerify();
              navigate("/volunteer/apply/");
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

export default Volunteer;
