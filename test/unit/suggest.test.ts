import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPrompt, parseAnswer, suggestPlaylist } from '../../src/background/suggest.ts';
import { installFakes } from './fakes.ts';

const playlists = [
  { id: 'A', title: 'Databases', itemCount: 1 },
  { id: 'B', title: 'React', itemCount: 2 },
];
const video = {
  id: 'v',
  title: 'Indexing explained',
  channel: 'Someone',
  description: 'x'.repeat(5000),
  tags: ['sql'],
};

test('the prompt numbers the playlists and cuts long descriptions', () => {
  const prompt = buildPrompt(video, playlists);
  assert.match(prompt, /1\. Databases\n2\. React/);
  assert.ok(prompt.length < 1000);
});

test('a chosen number becomes that playlist, without new names', () => {
  assert.deepEqual(parseAnswer('{"playlistNumber":2,"newPlaylistNames":["Other"]}', playlists), {
    playlistId: 'B',
    newPlaylistNames: [],
  });
});

test('no match, or a number that does not exist, falls back to new names', () => {
  for (const number of ['null', '0', '9']) {
    const answer = `{"playlistNumber":${number},"newPlaylistNames":["One","Two","Three"]}`;
    assert.deepEqual(parseAnswer(answer, playlists), {
      playlistId: null,
      newPlaylistNames: ['One', 'Two'],
    });
  }
});

test('an OpenAI error is passed on', async () => {
  installFakes(() => ({ status: 401, body: { error: { message: 'Incorrect API key' } } }));
  await assert.rejects(suggestPlaylist(video, playlists, 'bad'), /Incorrect API key/);
});
