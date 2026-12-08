import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { useCopy } from "@/components/volunteer-apply/shared";
import { cn } from "@/lib/utils";
import { adStringToBSString } from "@/utils/bs-calendar";
import "./date-calendar-toggle.css";

// Lazy-load the BS picker to keep the initial bundle small. The AD picker uses
// the already-bundled shadcn Calendar.
const BSDatePicker = lazy(() => import("@/components/admin/BSDatePicker"));
const ADDatePicker = lazy(() => import("@/components/admin/ADDatePicker"));

export type CalendarMode = "bs" | "ad";

interface DateCalendarToggleProps {
  /** AD "YYYY-MM-DD" or "" — the canonical stored value */
  value: string;
  /** Called with the AD ISO date whenever the user picks a date */
  onChange: (adDate: string) => void;
  /** Initial calendar mode; defaults to "bs" for citizenship, "ad" otherwise */
  defaultMode?: CalendarMode;
  id?: string;
  disabled?: boolean;
  /** AD date range limits */
  minAD?: string;
  maxAD?: string;
  "aria-invalid"?: boolean;
  "aria-required"?: boolean;
  className?: string;
}

function LoadingPlaceholder() {
  return (
    <div className="flex h-12 w-full items-center justify-center rounded-full border border-border bg-background px-5 text-muted-foreground">
      <span className="animate-pulse">…</span>
    </div>
  );
}

export function DateCalendarToggle({
  value,
  onChange,
  defaultMode = "bs",
  id,
  disabled,
  minAD,
  maxAD,
  "aria-invalid": ariaInvalid,
  "aria-required": ariaRequired,
  className,
}: DateCalendarToggleProps) {
  const { c } = useCopy();
  const [mode, setMode] = useState<CalendarMode>(defaultMode);

  // Keep the BS value in sync when value changes externally (e.g., date of birth
  // is used for validation). We derive BS from AD on the fly.
  const bsValue = value ? adStringToBSString(value) ?? "" : "";

  // Reset mode when defaultMode prop changes (e.g., user changes document type)
  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  const handleBSChange = useCallback(
    ({ adDate }: { bsDate: string; adDate: string }) => {
      onChange(adDate);
    },
    [onChange]
  );

  const handleADChange = useCallback(
    (adDate: string) => {
      onChange(adDate);
    },
    [onChange]
  );

  const toggleId = id ? `${id}-toggle` : undefined;

  return (
    <div className={cn("space-y-2", className)}>
      {/* Calendar mode toggle */}
      <div
        role="radiogroup"
        aria-label={c.calendarBSFull + " / " + c.calendarADFull}
        id={toggleId}
        className="flex items-center gap-1 rounded-full bg-muted p-0.5 text-xs w-fit"
      >
        <button
          type="button"
          role="radio"
          aria-checked={mode === "bs"}
          onClick={() => setMode("bs")}
          disabled={disabled}
          className={cn(
            "rounded-full px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            mode === "bs"
              ? "bg-background text-primary shadow-sm"
              : "text-muted-foreground hover:text-primary"
          )}
        >
          {c.calendarBS}
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === "ad"}
          onClick={() => setMode("ad")}
          disabled={disabled}
          className={cn(
            "rounded-full px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            mode === "ad"
              ? "bg-background text-primary shadow-sm"
              : "text-muted-foreground hover:text-primary"
          )}
        >
          {c.calendarAD}
        </button>
      </div>

      {/* Date picker */}
      <Suspense fallback={<LoadingPlaceholder />}>
        {mode === "bs" ? (
          <div
            aria-invalid={ariaInvalid}
            aria-required={ariaRequired}
            className={cn(
              "volunteer-bs-picker",
              ariaInvalid && "volunteer-bs-picker-invalid"
            )}
          >
            <BSDatePicker
              id={id}
              value={bsValue}
              onChange={handleBSChange}
              disabled={disabled}
            />
          </div>
        ) : (
          <ADDatePicker
            id={id}
            value={value}
            onChange={handleADChange}
            disabled={disabled}
            fromYear={minAD ? Number(minAD.slice(0, 4)) : undefined}
            toYear={maxAD ? Number(maxAD.slice(0, 4)) : undefined}
          />
        )}
      </Suspense>
    </div>
  );
}
