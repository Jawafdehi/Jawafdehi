// SPDX-License-Identifier: Hippocratic-3.0
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { documentsLeftOf, type DocumentsLeft } from "@/utils/document-preview-url";
import { localiseNumber } from "@/utils/number";

/** A full page load, not a router link: the Worker answers /sign-in. */
function SignIn({ className, returnUrl }: Readonly<{ className: string; returnUrl: string }>) {
  const { t } = useTranslation();
  return (
    <a href={`/sign-in?next=${encodeURIComponent(returnUrl)}`} className={className}>
      {t("documentPreview.signInShort")}
    </a>
  );
}

/** The thin line above an open document. Signing in comes back to that document, `returnUrl`. */
export function DocumentsLeftBar({ value, returnUrl }: Readonly<{ value: DocumentsLeft; returnUrl: string }>) {
  const { t, i18n } = useTranslation();
  const { left, signedIn } = value;
  return (
    <div role="status" className="flex min-h-11 shrink-0 items-center justify-between gap-4 bg-[#303134] px-4 text-base text-white">
      <span>
        {left === 0
          ? t("documentPreview.leftLast")
          : t(`documentPreview.${signedIn ? "leftPdfs" : "left"}`, { count: left, n: localiseNumber(String(left), i18n.language) })}
      </span>
      {signedIn ? null : <SignIn returnUrl={returnUrl} className="inline-flex min-h-11 items-center underline underline-offset-4" />}
    </div>
  );
}

/** For a reader who is not signed in, on a record page before anything is opened. Asking does not use one up. */
export function DocumentsLeftNote() {
  const { t, i18n } = useTranslation();
  const [value, setValue] = useState<DocumentsLeft | null>(null);

  useEffect(() => {
    let current = true;
    fetch("/documents-left", { cache: "no-store" })
      .then(documentsLeftOf)
      .catch(() => null)
      .then((answer) => {
        if (current) setValue(answer);
      });
    return () => {
      current = false;
    };
  }, []);

  if (!value || value.signedIn) return null;
  const digits = (n: number) => localiseNumber(String(n), i18n.language);
  return (
    <p className="mt-3 text-base leading-7 text-muted-foreground">
      {t("documentPreview.leftNote", { n: digits(value.limit), left: digits(value.left) })}{" "}
      <SignIn returnUrl={window.location.pathname + window.location.search} className="inline-flex min-h-11 items-center text-primary underline underline-offset-4" />
    </p>
  );
}
