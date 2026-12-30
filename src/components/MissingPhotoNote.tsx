// SPDX-License-Identifier: LicenseRef-Hippocratic-3.0
import { missingText } from "@/lib/no-files";
import { cn } from "@/lib/utils";
import { isMissingFile } from "@/utils/document-preview-url";

/** One line where a build without files leaves a photo out. Nothing when no photo is missing. */
export function MissingPhotoNote({
  urls,
  className,
}: Readonly<{ urls: Array<string | null | undefined>; className?: string }>) {
  if (!urls.some(isMissingFile)) return null;
  return <p className={cn("text-[15px] text-muted-foreground", className)}>{missingText("photo")}</p>;
}
