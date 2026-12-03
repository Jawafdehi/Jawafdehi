import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import { DrillContext, type DrillProps, type DrillState } from "./drill-context";

/** The previous state when nothing changed, so React bails out of the update. */
const next = (prev: DrillState | null, s: DrillState): DrillState =>
  prev && prev.id === s.id && prev.x === s.x && prev.y === s.y && prev.pinned === s.pinned ? prev : s;

const PAD = 12;
const OFFSET = 14;

/**
 * A drill-down panel for chart marks. The site's Tooltip is a one-line label by
 * design; this one carries a whole record (a problem, its outcome, the clause
 * that touches it), so it is a panel. Hover shows it, a tap or click pins it, and
 * keyboard focus shows it beside the focused mark.
 */
export function DrillProvider({
  render,
  closeHint,
  children,
}: Readonly<{ render: (id: string) => ReactNode; closeHint: string; children: ReactNode }>) {
  const [state, setState] = useState<DrillState | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  // The mark a pinned panel belongs to, so the panel can follow it on scroll.
  const anchor = useRef<Element | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const hide = useCallback(() => setState(null), []);

  const bind = useCallback(
    (id: string, label: string): DrillProps => ({
      "data-drill": id,
      "aria-label": label,
      tabIndex: 0,
      role: "button",
      onPointerEnter: (e) => {
        if (e.pointerType === "touch") return;
        const { clientX: x, clientY: y } = e;
        setState((s) => (s?.pinned ? s : next(s, { id, x, y, pinned: false })));
      },
      onPointerMove: (e) => {
        if (e.pointerType === "touch") return;
        const { clientX: x, clientY: y } = e;
        setState((s) => (s && !s.pinned && s.id === id ? next(s, { ...s, x, y }) : s));
      },
      onPointerLeave: (e) => {
        if (e.pointerType === "touch") return;
        setState((s) => (s && !s.pinned && s.id === id ? null : s));
      },
      onFocus: (e) => {
        const r = (e.currentTarget as Element).getBoundingClientRect();
        setState((s) => (s?.pinned ? s : next(s, { id, x: r.right, y: r.bottom, pinned: false })));
      },
      onBlur: () => setState((s) => (s && !s.pinned && s.id === id ? null : s)),
      onClick: (e) => {
        anchor.current = e.currentTarget as Element;
        const r = anchor.current.getBoundingClientRect();
        // A keyboard "click" has no pointer position: anchor to the element.
        const x = e.clientX || r.right;
        const y = e.clientY || r.bottom;
        setState((s) => next(s, { id, x, y, pinned: true }));
      },
      onKeyDown: (e) => {
        // Native buttons already turn Enter/Space into a click; SVG marks with
        // role="button" do not, so do it here and reuse each mark's own onClick
        // (the clause map's filtering included).
        if (e.key !== "Enter" && e.key !== " ") return;
        const el = e.currentTarget as Element;
        if (el.tagName === "BUTTON") return;
        e.preventDefault();
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      },
    }),
    [],
  );

  // Keep the panel on screen: flip to the other side of the pointer when it would
  // overflow the viewport.
  useLayoutEffect(() => {
    if (!state || !panel.current) {
      setPos((p) => (p === null ? p : null));
      return;
    }
    const { width, height } = panel.current.getBoundingClientRect();
    let left = state.x + OFFSET;
    let top = state.y + OFFSET;
    if (left + width > window.innerWidth - PAD) left = Math.max(PAD, state.x - width - OFFSET);
    if (top + height > window.innerHeight - PAD) top = Math.max(PAD, state.y - height - OFFSET);
    // Same place → same object, so React bails out instead of re-rendering.
    setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }));
    // Primitive deps: an equal state must not re-run this, or a state object
    // rebuilt on re-render (React replays queued updaters) loops forever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.id, state?.x, state?.y, state?.pinned]);

  // A pinned panel closes on a click elsewhere, Escape, or scrolling.
  useEffect(() => {
    if (!state) return;
    const onDown = (e: Event) => {
      const target = e.target as Element | null;
      if (panel.current?.contains(target)) return;
      if (target?.closest?.(`[data-drill="${state.id.replace(/["\\]/g, "\\$&")}"]`)) return;
      if (state.pinned) hide();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    // Scrolling closes a hover panel. A pinned one follows its mark (focusing a
    // mark on a short screen scrolls the page) and closes once the mark is gone.
    const onScroll = () => {
      const el = anchor.current;
      if (!state.pinned || !el?.isConnected) return hide();
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return hide();
      setState((s) => (s ? next(s, { ...s, x: r.right, y: r.bottom }) : s));
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
    };
  }, [state, hide]);

  const api = useMemo(() => ({ bind, activeId: state?.id ?? null }), [bind, state?.id]);
  const content = state ? render(state.id) : null;

  return (
    <DrillContext.Provider value={api}>
      {children}
      {state && content && (
        <div
          ref={panel}
          role="tooltip"
          className={cn(
            "fixed z-50 grid max-h-[calc(100dvh-24px)] max-w-[min(380px,calc(100vw-24px))] gap-1.5 overflow-y-auto overscroll-contain rounded-xl border border-border bg-background p-3 text-sm leading-6 shadow-lg",
            // A hover panel must never catch the pointer: if it lands under the
            // cursor, leave/enter would toggle it forever.
            state.pinned ? "pointer-events-auto" : "pointer-events-none",
          )}
          style={pos ?? { left: -9999, top: -9999 }}
        >
          {content}
          {state.pinned && <span className="border-t border-border pt-1 text-xs text-muted-foreground">{closeHint}</span>}
        </div>
      )}
    </DrillContext.Provider>
  );
}
