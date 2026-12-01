// URLs for the click-to-play YouTube embed (components/ui/lite-youtube).

/** The privacy-enhanced embed URL: autoplay (the reader just pressed play),
 * captions on by default, and related videos kept to this channel. */
export function youtubeEmbedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&cc_load_policy=1&rel=0`;
}

export function youtubePosterUrl(id: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
}
