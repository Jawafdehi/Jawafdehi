// A click-to-play YouTube video. Until the reader presses play the page holds
// only a poster (YouTube's own thumbnail, from i.ytimg.com) and a button: no
// iframe, no YouTube script, no cookies. Pressing play swaps in the
// youtube-nocookie.com player, autoplaying with captions on. The box (16:9, or
// 9:16 for a phone recording) is fixed before and after, so the swap causes no
// layout shift.
import { useState } from "react";

import { Play } from "@/components/icons";
import { cn } from "@/lib/utils";
import { youtubeEmbedUrl, youtubePosterUrl } from "@/lib/youtube-embed";

export function LiteYouTube({
  id,
  title,
  playLabel,
  vertical = false,
  className,
}: Readonly<{ id: string; title: string; playLabel: string; vertical?: boolean; className?: string }>) {
  const [playing, setPlaying] = useState(false);
  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-2xl border border-border/60 bg-primary-surface",
        // A phone recording stays phone-sized on desktop.
        vertical ? "aspect-[9/16] max-w-[22rem]" : "aspect-video",
        className,
      )}
    >
      {playing ? (
        <iframe
          src={youtubeEmbedUrl(id)}
          title={title}
          className="absolute inset-0 h-full w-full"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={playLabel}
          className="group absolute inset-0 h-full w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <img
            src={youtubePosterUrl(id)}
            alt=""
            loading="lazy"
            decoding="async"
            width={480}
            height={360}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <span
            aria-hidden="true"
            className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-primary-surface/85 text-primary-foreground shadow-lg transition-transform duration-150 group-hover:scale-105"
          >
            <Play className="ml-1 h-7 w-7 fill-current" />
          </span>
        </button>
      )}
    </div>
  );
}
