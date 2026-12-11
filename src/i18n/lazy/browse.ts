// The `browse.*` strings for the /browse hub pages, kept out of the main locale
// files (and so out of the entry chunk scripts/bundle-budget.mjs guards), as
// consultations.ts does. Imported for its side effect by pages/BrowseHub.tsx.
import i18n from "@/i18n/config";

import en from "./browse.en.json";
import ne from "./browse.ne.json";

i18n.addResourceBundle("en", "translation", { browse: en }, true, false);
i18n.addResourceBundle("ne", "translation", { browse: ne }, true, false);

export const BROWSE_STRINGS = { en, ne } as const;
