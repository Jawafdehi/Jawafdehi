import { useRef, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import type { ArchiveSearchType } from "@/types/search";
import { chipVariants } from "@/components/ui/chip";

type SearchTabsProps = {
  activeType: ArchiveSearchType;
  onChange: (type?: ArchiveSearchType) => void;
};

const allTabs: Array<{
  type: ArchiveSearchType;
  label: string;
  /** i18n key; tabs without one keep their fixed label. */
  labelKey?: string;
}> = [
  { type: "all", label: "All records" },
  { type: "series", label: "Series", labelKey: "series.search.tab" },
  { type: "case", label: "Cases" },
  { type: "entity", label: "Entities" },
  { type: "material", label: "Materials" },
  { type: "courtcase", label: "Court cases" },
];

// "all" is the absence of a type filter, not a value the caller stores.
function typeParam(type: ArchiveSearchType) {
  return type === "all" ? undefined : type;
}

export function SearchTabs({ activeType, onChange }: Readonly<SearchTabsProps>) {
  const { t } = useTranslation();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // On search a series comes AS a case (board, 29 Nov 2026): the Cases tab lists
  // it, first when the query names it, so there is no separate Series tab. The
  // tab still shows for an old `type=series` link, so that page keeps its
  // selected pill.
  const tabs = allTabs.filter((tab) => tab.type !== "series" || activeType === "series");

  // Arrow/Home/End move the selection, i.e. the automatic-activation form of
  // the WAI-ARIA tabs pattern. These tabs already select on click, so matching
  // that on the keyboard keeps the two behaving the same.
  function moveTo(index: number) {
    const next = (index + tabs.length) % tabs.length;
    tabRefs.current[next]?.focus();
    onChange(typeParam(tabs[next].type));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const moves: Record<string, () => void> = {
      ArrowRight: () => moveTo(index + 1),
      ArrowLeft: () => moveTo(index - 1),
      Home: () => moveTo(0),
      End: () => moveTo(tabs.length - 1),
    };
    const move = moves[event.key];
    if (!move) return;
    // Left/Right would otherwise also scroll this overflow-x row, and Home/End
    // would jump the whole page.
    event.preventDefault();
    move();
  }

  return (
    <div
      aria-label="Record type"
      // -m-1 p-1: the row scrolls sideways, and a scroller clips whatever
      // spills past its box, which cut the focus ring off every pill. The
      // padding gives the ring room; the negative margin keeps alignment.
      className="-m-1 flex min-w-0 gap-1 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      role="tablist"
    >
      {tabs.map((tab, index) => {
        const isActive = tab.type === activeType;
        return (
          <button
            aria-selected={isActive}
            // The shared switcher pill (ui/chip), so these tabs and every
            // other pill group on the site are one component.
            className={chipVariants({ active: isActive })}
            key={tab.type}
            onClick={() => onChange(typeParam(tab.type))}
            onKeyDown={(event) => handleKeyDown(event, index)}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            role="tab"
            // Roving tabindex: the tablist is ONE tab stop, not five. Without
            // it every tab sat in the sequence, so Tab walked the whole row
            // instead of moving past it to the results.
            tabIndex={isActive ? 0 : -1}
            type="button"
          >
            {tab.labelKey ? t(tab.labelKey, tab.label) : tab.label}
          </button>
        );
      })}
    </div>
  );
}
