import { useTranslation } from "react-i18next";

import { ThumbsUp } from "@/components/icons";
import { cn } from "@/lib/utils";

interface SupportButtonProps {
  count: number;
  supported: boolean;
  /** Closed consultation: the count only, no button to press. */
  disabled?: boolean;
  busy?: boolean;
  formatNumber: (n: number) => string;
  onToggle: () => void;
}

/** A thumbs-up on an issue, with how many gave one. Pressed = this browser gave one. */
export function SupportButton({ count, supported, disabled, busy, formatNumber, onToggle }: Readonly<SupportButtonProps>) {
  const { t } = useTranslation();
  const label = t(supported ? "consultations.issues.supported" : "consultations.issues.support");
  return (
    <button
      type="button"
      aria-pressed={supported}
      aria-label={`${label} (${formatNumber(count)})`}
      title={disabled ? t("consultations.issues.supportClosed") : undefined}
      disabled={disabled || busy}
      onClick={onToggle}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
        supported ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted",
      )}
    >
      <ThumbsUp aria-hidden="true" className={cn("h-3.5 w-3.5", supported && "fill-current")} />
      <span>{label}</span>
      <span className="tabular-nums">{formatNumber(count)}</span>
    </button>
  );
}
