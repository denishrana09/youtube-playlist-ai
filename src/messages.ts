// Everything the pages can ask the background worker to do, with its input and output.
import type { Model } from './models.ts';

export interface Playlist {
  id: string;
  title: string;
  itemCount: number;
}

export interface Video {
  id: string;
  title: string;
  channel: string;
  description: string;
  tags: string[];
}

export interface Suggestion {
  /** Existing playlists that fit, best first. */
  playlistIds: string[];
  newPlaylistNames: string[];
  /** The name of the model that answered, and how long it took. */
  model: string;
  seconds: number;
}

export interface Channel {
  id: string;
  title: string;
}

export interface VideoOptions {
  video: Video;
  playlists: Playlist[];
}

export interface Actions {
  getAccount: { input: object; output: Channel | null };
  signIn: { input: object; output: Channel };
  signOut: { input: object; output: null };
  getVideoOptions: { input: { videoId: string }; output: VideoOptions };
  suggest: { input: VideoOptions; output: Suggestion };
  testModel: { input: { model: Model }; output: { seconds: number; correct: boolean } };
  openSettings: { input: object; output: null };
  addToPlaylist: { input: { videoId: string; playlistId: string }; output: null };
  createPlaylist: { input: { title: string }; output: Playlist };
}

export type ActionName = keyof Actions;
export type Request = { [A in ActionName]: { action: A } & Actions[A]['input'] }[ActionName];
export type Response<T> = { ok: true; data: T } | { ok: false; error: string; signedOut: boolean };

/** Thrown when the user has to sign in (again) before the action can work. */
export class SignedOutError extends Error {}

/** Asks the background worker to run an action. Throws if the action failed. */
export async function send<A extends ActionName>(
  action: A,
  input: Actions[A]['input']
): Promise<Actions[A]['output']> {
  // After the extension is reloaded, pages that were already open lose their connection to it.
  if (!chrome.runtime?.id) throw new Error('The extension was updated. Please reload this page.');
  const response: Response<Actions[A]['output']> = await chrome.runtime.sendMessage({
    action,
    ...input,
  });
  if (response.ok) return response.data;
  throw response.signedOut ? new SignedOutError(response.error) : new Error(response.error);
}
