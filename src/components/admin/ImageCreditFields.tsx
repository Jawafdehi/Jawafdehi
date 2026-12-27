import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ImageCredit } from "@/types/jds";

const EMPTY: ImageCredit = { text: "", url: "", license: "" };

const FIELDS = [
  { key: "text", label: "Photo credit", placeholder: "तस्बिर: … / Photo: …", max: 255 },
  { key: "url", label: "Page the photo came from", placeholder: "https://", max: 500 },
  { key: "license", label: "Licence (if stated)", placeholder: "CC BY-SA 4.0", max: 100 },
] as const;

/** The three credit inputs shared by the case and profile picture fields. */
export default function ImageCreditFields({
  credit,
  onChange,
  disabled,
}: Readonly<{
  credit: ImageCredit | null | undefined;
  onChange: (next: ImageCredit) => void;
  disabled?: boolean;
}>) {
  const id = useId();
  const value = credit ?? EMPTY;
  return (
    <div className="space-y-2">
      {FIELDS.map(({ key, label, placeholder, max }) => (
        <div key={key} className="space-y-1">
          <Label htmlFor={`${id}-${key}`} className="text-xs">{label}</Label>
          <Input
            id={`${id}-${key}`}
            type={key === "url" ? "url" : "text"}
            value={value[key]}
            placeholder={placeholder}
            maxLength={max}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, [key]: e.target.value })}
          />
        </div>
      ))}
      {!value.text.trim() && (
        <p className="text-xs text-muted-foreground">
          No credit yet. Add one unless this picture is our own work.
        </p>
      )}
    </div>
  );
}
