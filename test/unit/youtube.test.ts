import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addToPlaylist, createPlaylist, listPlaylists } from '../../src/background/youtube.ts';
import { installFakes, signInAs } from './fakes.ts';

const playlistItem = (id: string) => ({
  id,
  snippet: { title: `Title ${id}` },
  contentDetails: { itemCount: 3 },
});

test('all pages of playlists are loaded, with their counts', async () => {
  installFakes(({ url }) =>
    url.searchParams.get('pageToken') === 'page2'
      ? { body: { items: [playlistItem('B')] } }
      : { body: { items: [playlistItem('A')], nextPageToken: 'page2' } }
  );
  signInAs('Me');
  assert.deepEqual(await listPlaylists(), [
    { id: 'A', title: 'Title A', itemCount: 3 },
    { id: 'B', title: 'Title B', itemCount: 3 },
  ]);
});

test('a rejected token is renewed once and the request repeated', async () => {
  const sent = installFakes(({ url, headers }) => {
    if (url.pathname === '/token') return { body: { access_token: 'new-token', expires_in: 3600 } };
    return headers.Authorization === 'Bearer new-token' ? {} : { status: 401 };
  });
  signInAs('Me');
  await addToPlaylist('video', 'playlist');
  assert.equal(sent.length, 3);
});

test('a failed add is reported as a failure', async () => {
  installFakes(() => ({ status: 404, body: { error: { message: 'Playlist not found' } } }));
  signInAs('Me');
  await assert.rejects(addToPlaylist('video', 'gone'), /Playlist not found/);
});

test('a used-up quota gets a clear message', async () => {
  installFakes(() => ({
    status: 403,
    body: { error: { message: 'x', errors: [{ reason: 'quotaExceeded' }] } },
  }));
  signInAs('Me');
  await assert.rejects(addToPlaylist('video', 'playlist'), /limit is used up/);
});

test('a new playlist is private, and starts empty', async () => {
  const sent = installFakes(() => ({ body: { id: 'new' } }));
  signInAs('Me');
  assert.deepEqual(await createPlaylist('Cooking'), { id: 'new', title: 'Cooking', itemCount: 0 });
  assert.equal(JSON.parse(sent[0]!.body).status.privacyStatus, 'private');
});
