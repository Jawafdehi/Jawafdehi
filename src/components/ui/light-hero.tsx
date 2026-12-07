import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { ShaderBackdrop } from "@/components/brand-shaders/shader-backdrop";
import { Eyebrow } from "@/components/ui/eyebrow";

/**
 * The light page hero (/updates, /products, /faq, /volunteer): the archive's
 * diamond field inverted onto the white page and faded toward the words, the
 * site's eyebrow, a display title, an optional line and actions.
 */
export function LightHero({
  id,
  eyebrow,
  title,
  description,
  actions,
  children,
  shader = true,
  art,
  tight = false,
}: Readonly<{
  id: string;
  eyebrow: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Anything further under the line: a note, a link, a notice. */
  children?: ReactNode;
  /** The diamond field behind the title; off on the plain reading pages. */
  shader?: boolean;
  /** Art to show in the field's place (same box and fade), e.g. /volunteer's people. */
  art?: ReactNode;
  /**
   * Less room under the words, for a page whose content (a form) follows
   * straight on: the hero's full bottom padding left a gap that read as the
   * end of the page.
   */
  tight?: boolean;
}>) {
  return (
    <section aria-labelledby={id} className="relative isolate overflow-hidden">
      {shader && !art ? (
        <div
          aria-hidden="true"
          // Phones: the empty top-right beside the short title, clear of the
          // line and the actions under it. md up: the right two thirds.
          className="light-hero-field absolute right-0 top-0 -z-10 h-3/5 w-3/4 md:inset-y-0 md:h-auto md:w-2/3"
        >
          <ShaderBackdrop design="diamondLight" />
        </div>
      ) : null}
      <div className={cn("layout-container pt-16 md:pt-24", tight ? "pb-8 md:pb-10" : "pb-16 md:pb-24")}>
        {/* Art (unlike the shader) never sits under the words: a band above
            them on phones, its own column beside them from lg up. */}
        <div className={art ? "lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-center lg:gap-12" : undefined}>
          {art ? (
            <div aria-hidden="true" className="mb-8 h-40 sm:h-52 lg:order-2 lg:mb-0 lg:h-[26rem]">
              {art}
            </div>
          ) : null}
          <div>
            <Eyebrow>{eyebrow}</Eyebrow>
            <h1 id={id} className="font-home-display mt-4 max-w-4xl text-4xl text-primary sm:text-5xl md:text-6xl">
              {title}
            </h1>
            {description ? <p className="mt-4 max-w-xl text-lg leading-7 text-muted-foreground">{description}</p> : null}
            {actions ? <div className="mt-8 flex flex-wrap items-center gap-3">{actions}</div> : null}
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
