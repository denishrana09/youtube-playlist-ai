/**
 * Returns the video ID a link plays, or null if the link is not for one single video.
 * Links to whole playlists and mixes also carry a video ID, but have a list without an index.
 */
export function videoIdFromLink(href: string): string | null {
  const url = new URL(href, 'https://www.youtube.com');
  if (url.pathname !== '/watch') return null;
  if (url.searchParams.has('list') && !url.searchParams.has('index')) return null;
  return url.searchParams.get('v');
}
