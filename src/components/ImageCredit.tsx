import type { ImageCredit as Credit } from "@/types/jds";

/** The line under a photo saying who made it. Renders nothing without a credit. */
export function ImageCredit({ credit, className = "" }: Readonly<{ credit?: Credit | null; className?: string }>) {
  if (!credit?.text) return null;
  return (
    <p className={`break-words text-sm text-muted-foreground ${className}`} data-testid="image-credit">
      {/* Entity records are free-form JSON, so the scheme is checked here too. */}
      {/^https?:\/\//i.test(credit.url) ? (
        <a href={credit.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
          {credit.text}
        </a>
      ) : (
        credit.text
      )}
      {credit.license ? ` · ${credit.license}` : null}
    </p>
  );
}
