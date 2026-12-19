// Service worker: runs the actions that the YouTube page and the settings page ask for.
import {
  SignedOutError,
  type ActionName,
  type Actions,
  type Request,
  type Response,
  type VideoOptions,
} from '../messages.ts';
import { getAccount, signIn, signOut } from './auth.ts';
import { suggestPlaylist } from './suggest.ts';
import { addToPlaylist, createPlaylistWith, getVideo, listPlaylists } from './youtube.ts';

async function getVideoOptions(videoId: string): Promise<VideoOptions> {
  const [video, playlists, { openaiApiKey }] = await Promise.all([
    getVideo(videoId),
    listPlaylists(),
    chrome.storage.local.get('openaiApiKey'),
  ]);
  const options = { video, playlists, suggestion: null, suggestionNote: null };
  if (!openaiApiKey) {
    return { ...options, suggestionNote: 'Add an OpenAI key in settings to get suggestions.' };
  }
  try {
    const suggestion = await suggestPlaylist(video, playlists, openaiApiKey as string);
    return { ...options, suggestion };
  } catch (error) {
    // A failed suggestion must not stop the user from choosing a playlist by hand.
    const reason = error instanceof Error ? error.message : String(error);
    return { ...options, suggestionNote: `No AI suggestion: ${reason}` };
  }
}

const handlers: {
  [A in ActionName]: (input: Actions[A]['input']) => Promise<Actions[A]['output']>;
} = {
  getAccount,
  signIn,
  signOut,
  getVideoOptions: ({ videoId }) => getVideoOptions(videoId),
  addToPlaylist: ({ videoId, playlistId }) => addToPlaylist(videoId, playlistId),
  createPlaylist: ({ videoId, title }) => createPlaylistWith(videoId, title),
};

chrome.runtime.onMessage.addListener((request: Request, _sender, sendResponse) => {
  const handler = handlers[request.action] as (input: object) => Promise<unknown>;
  handler(request).then(
    (data) => sendResponse({ ok: true, data } satisfies Response<unknown>),
    (error) =>
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        signedOut: error instanceof SignedOutError,
      } satisfies Response<unknown>)
  );
  return true; // Keeps the channel open for the async answer.
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
