// The `consultations.*` strings, kept out of the main locale files so they load
// with the consultation pages (all lazy chunks) instead of in the entry chunk that
// scripts/bundle-budget.mjs guards. Import this module for its side effect from
// any page or admin screen that uses `consultations.*` keys; registering twice is
// harmless (deep merge, no overwrite).
import i18n from "@/i18n/config";

import en from "./consultations.en.json";
import ne from "./consultations.ne.json";

i18n.addResourceBundle("en", "translation", { consultations: en }, true, false);
i18n.addResourceBundle("ne", "translation", { consultations: ne }, true, false);

export const CONSULTATION_STRINGS = { en, ne } as const;
