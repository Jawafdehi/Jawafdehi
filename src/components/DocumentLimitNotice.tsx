// SPDX-License-Identifier: Hippocratic-3.0
import { useTranslation } from "react-i18next";

// Here rather than in the locale files, which every visitor downloads before the
// first paint. This chunk loads only when a file is refused.
const TEXT = {
  ne: ["छोटो समयमा धेरै पृष्ठ र फाइल खोलिएकाले यो फाइल अहिले खुलेन।", "अगाडि बढ्ने उपाय हेर्नुहोस्"],
  en: ["This file did not open because many pages and files were opened in a short time.", "See how to continue"],
};

/** Shown in the file viewer when the Worker answers 429 (worker/visitor-limits.ts). */
export function DocumentLimitNotice() {
  const { i18n } = useTranslation();
  const [what, how] = i18n.language?.startsWith("en") ? TEXT.en : TEXT.ne;
  const next = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  return (
    <>
      <p>{what}</p>
      <a className="mt-3 inline-flex min-h-11 items-center font-semibold underline" href={`/human-check?next=${encodeURIComponent(next)}`}>
        {how}
      </a>
    </>
  );
}
