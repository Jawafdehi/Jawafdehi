// URLs for the click-to-play YouTube embed (components/ui/lite-youtube).

/** The privacy-enhanced embed URL: autoplay (the reader just pressed play),
 * captions on by default, and related videos kept to this channel. */
export function youtubeEmbedUrl(id: string, start = 0): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&cc_load_policy=1&rel=0${start ? `&start=${start}` : ""}`;
}

const YOUTUBE_ID_RE = /^https?:\/\/(?:www\.|m\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/))([\w-]{11})(?![\w-])/;

/** The video's id from a youtube.com / youtu.be URL (watch, shorts), or null. */
export const youtubeId = (url: string): string | null => YOUTUBE_ID_RE.exec(url.trim())?.[1] ?? null;

export function youtubePosterUrl(id: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
}
