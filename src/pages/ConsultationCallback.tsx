import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Helmet } from "react-helmet-async";

import { completePublicSignIn } from "@/services/public-oidc";
import "@/i18n/lazy/consultations";

/** /consultations/callback — finishes the public sign-in and returns to the draft. */
export default function ConsultationCallback() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    // The code can be exchanged once; StrictMode runs effects twice in dev.
    if (ran.current) return;
    ran.current = true;
    completePublicSignIn()
      .then((returnTo) => navigate(returnTo, { replace: true }))
      .catch(() => setFailed(true));
  }, [navigate]);

  return (
    <main className="layout-container py-16 text-center">
      <Helmet>
        <title>{t("consultations.signingIn")} — Jawafdehi</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      {failed ? (
        <p>
          {t("consultations.signInFailed")}{" "}
          <Link to="/consultations/" className="text-primary underline">
            {t("consultations.listTitle")}
          </Link>
        </p>
      ) : (
        <p aria-live="polite">{t("consultations.signingIn")}</p>
      )}
    </main>
  );
}
