// SPDX-License-Identifier: Hippocratic-3.0
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";

import { Lock } from "@/components/icons";
import type { Restriction } from "@/lib/material-access";

// Here, not in the locale files: those load on every page and are at the budget.
const COPY = {
  en: {
    preview: "You are reading the start of this document.",
    closed: "This document is closed.",
    sign_in: "Sign in with a free account to read all of it.",
    role: "The full text is open only to readers who have been given access. To ask for permission, write to inquiry@jawafdehi.org.",
    sensitive: "The full text is open only to readers who have been given access. To ask for permission, write to inquiry@jawafdehi.org.",
    // No reason given: that we are working on a case is not public.
    unpublished: "",
    signIn: "Sign in",
  },
  ne: {
    preview: "तपाईं यो कागजातको सुरुको भाग पढ्दै हुनुहुन्छ।",
    closed: "यो कागजात बन्द छ।",
    sign_in: "पूरै पढ्न निःशुल्क खाताबाट साइन इन गर्नुहोस्।",
    role: "पूरा पाठ अनुमति पाएका पाठकले मात्र पढ्न सक्छन्। अनुमतिका लागि inquiry@jawafdehi.org मा लेख्नुहोस्।",
    sensitive: "पूरा पाठ अनुमति पाएका पाठकले मात्र पढ्न सक्छन्। अनुमतिका लागि inquiry@jawafdehi.org मा लेख्नुहोस्।",
    unpublished: "",
    signIn: "साइन इन गर्नुहोस्",
  },
};

/** Why a document is closed or shortened, and the way on when there is one. */
export function RestrictedNotice({ restriction, signedIn }: Readonly<{ restriction: Restriction; signedIn: boolean }>) {
  const { i18n } = useTranslation();
  const { pathname, search } = useLocation();
  const copy = COPY[i18n.language?.startsWith("ne") ? "ne" : "en"];
  const { access, reason } = restriction;
  // Empty for "unpublished", which must look exactly like no reason at all.
  const why = reason ? copy[reason] : "";
  return (
    <div data-testid="restricted-notice" className="mt-6 flex max-w-3xl items-start gap-3 rounded-2xl bg-muted px-5 py-4 text-primary">
      <Lock className="mt-1 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
      <div className="text-base leading-7">
        <p>
          {copy[access]}
          {why ? ` ${why}` : null}
        </p>
        {signedIn || !why ? null : (
          // A full page load, not a router link: the Worker answers /sign-in.
          <a
            href={`/sign-in?next=${encodeURIComponent(pathname + search)}`}
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {copy.signIn}
          </a>
        )}
      </div>
    </div>
  );
}
