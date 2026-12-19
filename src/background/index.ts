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
import { suggestPlaylists, testModel } from './suggest.ts';
import { addToPlaylist, createPlaylist, getVideo, listPlaylists } from './youtube.ts';

async function getVideoOptions(videoId: string): Promise<VideoOptions> {
  const [video, playlists] = await Promise.all([getVideo(videoId), listPlaylists()]);
  return { video, playlists };
}

async function openSettings(): Promise<null> {
  await chrome.runtime.openOptionsPage();
  return null;
}

const handlers: {
  [A in ActionName]: (input: Actions[A]['input']) => Promise<Actions[A]['output']>;
} = {
  getAccount,
  signIn,
  signOut,
  getVideoOptions: ({ videoId }) => getVideoOptions(videoId),
  suggest: ({ video, playlists }) => suggestPlaylists(video, playlists),
  testModel: ({ model }) => testModel(model),
  openSettings,
  addToPlaylist: ({ videoId, playlistId }) => addToPlaylist(videoId, playlistId),
  createPlaylist: ({ title }) => createPlaylist(title),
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

chrome.action.onClicked.addListener(openSettings);
