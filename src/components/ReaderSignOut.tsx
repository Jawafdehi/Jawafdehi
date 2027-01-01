// SPDX-License-Identifier: Hippocratic-3.0
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { isSignedIn } from "@/lib/signed-in";

// Here, not in the locale files: those load on every page and are at the budget.
const COPY = {
  en: { signOut: "Sign out", failed: "Sign-out failed. Try again" },
  ne: { signOut: "साइन आउट", failed: "साइन आउट भएन। फेरि प्रयास गर्नुहोस्" },
};

/** The footer's "Sign out", for a reader who signed in on this site. */
export function ReaderSignOut() {
  const { i18n } = useTranslation();
  const copy = COPY[i18n.language?.startsWith("ne") ? "ne" : "en"];
  // Never on the server or on first paint: the page is shared, and hydration must match.
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setShown(isSignedIn(document.cookie)), []);
  if (!shown) return null;

  async function signOut() {
    setFailed(false);
    try {
      const response = await fetch("/sign-out", { method: "POST" });
      if (!response.ok) throw new Error(String(response.status));
      // What only this reader could see must leave the page too.
      window.location.reload();
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <button type="button" onClick={() => void signOut()} className="transition-colors hover:text-[var(--footer-fg)]">
        {failed ? copy.failed : copy.signOut}
      </button>
      {/* Beside the button, not in it: text inside a status does not count towards the button's name. */}
      <span role="status" className="sr-only">{failed ? copy.failed : ""}</span>
    </>
  );
}
