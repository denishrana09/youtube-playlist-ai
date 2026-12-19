// The YouTube Data API calls the extension needs. Reads cost 1 quota unit, writes cost 50.
import type { Playlist, Video } from '../messages.ts';
import { getAccessToken } from './auth.ts';

const API = 'https://www.googleapis.com/youtube/v3';

const TIMEOUT_MS = 15_000;

async function call(
  path: string,
  params: Record<string, string>,
  body?: object,
  timeoutMs = TIMEOUT_MS
) {
  const url = `${API}/${path}?${new URLSearchParams(params)}`;
  const attempt = (token: string) =>
    fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeoutMs),
    });

  let response = await attempt(await getAccessToken());
  if (response.status === 401) response = await attempt(await getAccessToken(true));

  const result = await response.json().catch(() => ({}));
  if (response.ok) return result;
  if (result.error?.errors?.[0]?.reason === 'quotaExceeded') {
    throw new Error("Today's YouTube limit is used up. It resets at midnight Pacific Time.");
  }
  throw new Error(`YouTube: ${result.error?.message ?? `error ${response.status}`}`);
}

export async function listPlaylists(): Promise<Playlist[]> {
  const playlists: Playlist[] = [];
  let pageToken: string | undefined;
  do {
    const page = await call('playlists', {
      part: 'snippet,contentDetails',
      mine: 'true',
      maxResults: '50',
      ...(pageToken && { pageToken }),
    });
    for (const item of page.items ?? []) {
      playlists.push({
        id: item.id,
        title: item.snippet.title,
        itemCount: item.contentDetails.itemCount,
      });
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  return playlists;
}

/** Reads the titles of the first videos of a playlist, without removed ones. */
export async function listVideoTitles(
  playlistId: string,
  count: number,
  timeoutMs: number
): Promise<string[]> {
  const params = { part: 'snippet', playlistId, maxResults: String(count) };
  const { items } = await call('playlistItems', params, undefined, timeoutMs);
  return (items ?? [])
    .map((item: { snippet: { title: string } }) => item.snippet.title)
    .filter((title: string) => title !== 'Private video' && title !== 'Deleted video');
}

export async function getVideo(videoId: string): Promise<Video> {
  const { items } = await call('videos', { part: 'snippet', id: videoId });
  const snippet = items?.[0]?.snippet;
  if (!snippet) throw new Error('YouTube could not find this video.');
  return {
    id: videoId,
    title: snippet.title,
    channel: snippet.channelTitle,
    description: snippet.description,
    tags: snippet.tags ?? [],
  };
}

export async function addToPlaylist(videoId: string, playlistId: string): Promise<null> {
  await call(
    'playlistItems',
    { part: 'snippet' },
    { snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } }
  );
  return null;
}

export async function createPlaylist(title: string): Promise<Playlist> {
  const { id } = await call(
    'playlists',
    { part: 'snippet,status' },
    { snippet: { title }, status: { privacyStatus: 'private' } }
  );
  return { id, title, itemCount: 0 };
}
