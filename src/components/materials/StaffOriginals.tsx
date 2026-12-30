import { useState } from "react";
import { Download, Eye, FileText, Lock } from "@/components/icons";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  getMaterialOriginal,
  type OriginalArtifact,
  type StaffOriginals as StaffOriginalsFlags,
} from "@/services/datalake-api";
import { NO_FILES } from "@/utils/document-preview-url";

/**
 * The staff-only originals of a document: the file as the publisher issued it,
 * and our UNREDACTED transcript.
 *
 * Shown only when the material payload carries `jawafdehi:staffOriginals`,
 * which the API adds for callers holding the unredacted permission and for
 * nobody else. The buttons never hold a URL: each click asks the API for a
 * signed link that expires within minutes, so nothing on the page (or in a
 * shared screenshot of its HTML) leads anywhere afterwards.
 */
const BUTTON_CLASS = "h-auto min-h-11 justify-start gap-3 px-4 py-2.5 text-left";

export function StaffOriginals({ tail, flags }: { tail: string; flags: StaffOriginalsFlags }) {
  const [busy, setBusy] = useState<string | null>(null);
  if (NO_FILES) return null;

  async function open(artifact: OriginalArtifact, download: boolean) {
    const id = `${artifact}:${download ? "download" : "view"}`;
    // A publisher's file is its own URL, served with headers we do not control,
    // so "download" could replace this page with it: give it a tab too.
    const publisher = artifact === "document" && flags.documentHostedBy === "publisher";
    // Opened inside the click, before the request: a window opened after an
    // await is a popup, and mobile Safari blocks it.
    const needsTab = !download || publisher;
    const tab = needsTab ? window.open("about:blank", "_blank") : null;
    if (needsTab && !tab) {
      // Never fall back to navigating this page: View would replace it.
      toast.error("Your browser blocked the new tab. Allow pop-ups for this site and try again.");
      return;
    }
    if (tab) tab.opener = null;
    setBusy(id);
    try {
      const link = await getMaterialOriginal(tail, artifact, download);
      if (tab) {
        tab.location.href = link.url;
      } else if (link.hosted_by === "us") {
        // Ours, signed as an attachment: downloads without leaving the page.
        window.location.assign(link.url);
      } else {
        // A publisher's file we did not expect (stale flags): its own tab.
        const late = window.open(link.url, "_blank");
        if (late) late.opener = null;
        else toast.error("Your browser blocked the new tab. Allow pop-ups for this site and try again.");
      }
    } catch {
      tab?.close();
      toast.error("Could not open the original. Your session may have expired; sign in again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="material-staff-originals-heading" data-testid="staff-originals">
      <h2
        id="material-staff-originals-heading"
        className="flex items-center gap-2 text-lg font-semibold text-foreground"
      >
        <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        Staff only
      </h2>
      <Separator className="mt-3" />
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Unredacted. Do not share these files or their links.
      </p>
      <div className="mt-4 grid gap-3">
        {flags.document ? (
          <>
            <Button
              type="button"
              variant="ghost"
              className={BUTTON_CLASS}
              disabled={busy !== null}
              onClick={() => open("document", false)}
            >
              <Eye className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              View original
            </Button>
            <Button
              type="button"
              variant="ghost"
              className={BUTTON_CLASS}
              disabled={busy !== null}
              onClick={() => open("document", true)}
            >
              <Download className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              Download original
            </Button>
          </>
        ) : null}
        {flags.transcript ? (
          <>
            <Button
              type="button"
              variant="ghost"
              className={BUTTON_CLASS}
              disabled={busy !== null}
              onClick={() => open("transcript", false)}
            >
              <FileText className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              Unredacted transcript
            </Button>
            <Button
              type="button"
              variant="ghost"
              className={BUTTON_CLASS}
              disabled={busy !== null}
              onClick={() => open("transcript", true)}
            >
              <Download className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              Download unredacted transcript
            </Button>
          </>
        ) : null}
      </div>
    </section>
  );
}
