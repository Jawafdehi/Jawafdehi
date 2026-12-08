import { useCallback, useEffect, useState } from "react";
import { useCopy, INPUT_SHAPE, INVALID_RING } from "@/components/volunteer-apply/shared";
import { cn } from "@/lib/utils";
import { adStringToBSString } from "@/utils/bs-calendar";
import BSDatePicker from "@/components/admin/BSDatePicker";
import { Input } from "@/components/ui/input";
import "./date-calendar-toggle.css";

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

  // Validate AD date against bounds before updating
  const handleADChange = useCallback(
    (adDate: string) => {
      // Allow clearing the field
      if (!adDate) {
        onChange(adDate);
        return;
      }
      // Reject out-of-range dates
      if ((minAD && adDate < minAD) || (maxAD && adDate > maxAD)) {
        return;
      }
      onChange(adDate);
    },
    [onChange, minAD, maxAD]
  );

  // BS picker emits both bsDate and adDate; validate the AD date
  const handleBSChange = useCallback(
    ({ adDate }: { bsDate: string; adDate: string }) => {
      handleADChange(adDate);
    },
    [handleADChange]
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
        <Input
          id={id}
          type="date"
          value={value}
          onChange={(e) => handleADChange(e.target.value)}
          disabled={disabled}
          min={minAD}
          max={maxAD}
          aria-invalid={ariaInvalid}
          aria-required={ariaRequired}
          className={cn(INPUT_SHAPE, ariaInvalid && INVALID_RING)}
        />
      )}
    </div>
  );
}
