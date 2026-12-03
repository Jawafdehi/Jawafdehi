import { createContext, useContext, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

// The drill-down panel's context, apart from DrillTip.tsx so that file exports
// only its component.
export interface DrillState {
  id: string;
  x: number;
  y: number;
  pinned: boolean;
}

export interface DrillApi {
  /** Props that make an element (HTML or SVG) open the panel for `id`. */
  bind: (id: string, label: string) => DrillProps;
  activeId: string | null;
}

export interface DrillProps {
  "data-drill": string;
  "aria-label": string;
  tabIndex: number;
  role: "button";
  onPointerEnter: (e: PointerEvent<Element>) => void;
  onPointerMove: (e: PointerEvent<Element>) => void;
  onPointerLeave: (e: PointerEvent<Element>) => void;
  onFocus: (e: FocusEvent<Element>) => void;
  onBlur: () => void;
  onClick: (e: MouseEvent<Element>) => void;
  onKeyDown: (e: KeyboardEvent<Element>) => void;
}

export const DrillContext = createContext<DrillApi | null>(null);

export function useDrill(): DrillApi {
  const api = useContext(DrillContext);
  if (!api) throw new Error("useDrill needs a <DrillProvider>");
  return api;
}

