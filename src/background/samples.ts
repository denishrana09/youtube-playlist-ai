// A few video titles from each playlist. They tell the AI what a playlist is really about.
import type { Playlist } from '../messages.ts';
import { listVideoTitles } from './youtube.ts';

const TITLES_PER_PLAYLIST = 5;
const AT_ONCE = 10;
/** Never keep a suggestion waiting longer than this. The rest is loaded the next time. */
const TIME_LIMIT_MS = 5000;
/** YouTube's rules allow keeping this data for 30 days. */
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

interface Sample {
  titles: string[];
  itemCount: number;
  savedAt: number;
}

/** Returns titles by playlist ID. Only new and changed playlists are read from YouTube. */
export async function getSampleTitles(playlists: Playlist[]): Promise<Record<string, string[]>> {
  const stored = await chrome.storage.local.get('samples');
  const known = (stored.samples ?? {}) as Record<string, Sample>;
  const samples: Record<string, Sample> = {};
  const missing: Playlist[] = [];
  const now = Date.now();
  for (const playlist of playlists) {
    const sample = known[playlist.id];
    if (sample?.itemCount === playlist.itemCount && now - sample.savedAt < MAX_AGE_MS) {
      samples[playlist.id] = sample;
    } else if (playlist.itemCount > 0) {
      missing.push(playlist);
    }
  }

  while (missing.length && Date.now() - now < TIME_LIMIT_MS) {
    await Promise.all(
      missing.splice(0, AT_ONCE).map(async ({ id, itemCount }) => {
        try {
          const titles = await listVideoTitles(id, TITLES_PER_PLAYLIST, TIME_LIMIT_MS);
          samples[id] = { titles, itemCount, savedAt: now };
        } catch {
          // One unreadable playlist must not stop the suggestion. It is tried again next time.
        }
      })
    );
  }
  await chrome.storage.local.set({ samples });
  return Object.fromEntries(Object.entries(samples).map(([id, { titles }]) => [id, titles]));
}
