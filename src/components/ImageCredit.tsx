import type { ImageCredit as Credit } from "@/types/jds";

// Entity records are free-form JSON, so the scheme is checked here too. A licence is
// often stored as an address: show its site name, not the whole address.
function linked(url: string, text?: string) {
  if (!/^https?:\/\//i.test(url)) return text ?? url;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
      {text ?? url.split("/")[2].replace(/^www\./, "")}
    </a>
  );
}

/** The line under a photo saying who made it. Renders nothing without a credit. */
export function ImageCredit({ credit, className = "" }: Readonly<{ credit?: Credit | null; className?: string }>) {
  if (!credit?.text) return null;
  return (
    <p className={`break-words text-sm text-muted-foreground ${className}`} data-testid="image-credit">
      {linked(credit.url, credit.text)}
      {credit.license ? <> · {linked(credit.license)}</> : null}
    </p>
  );
}
