import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPrompt, MODELS, parseAnswer, suggestPlaylist } from '../../src/background/suggest.ts';
import { installFakes, storage } from './fakes.ts';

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

test('an answer that is not the agreed JSON gets a clear message', () => {
  for (const answer of ['Databases', '{"playlistNumber":null}']) {
    assert.throws(() => parseAnswer(answer, playlists), /could not be read/);
  }
});

test('only free models are asked, so a suggestion can never cost money', async () => {
  const content = '{"playlistNumber":1,"newPlaylistNames":[]}';
  const sent = installFakes(() => ({ body: { choices: [{ message: { content } }] } }));
  storage.openRouterKey = 'key';
  assert.equal((await suggestPlaylist(video, playlists)).playlistId, 'A');
  const request = JSON.parse(sent[0]!.body);
  assert.deepEqual(request.models, MODELS);
  assert.equal(request.model, undefined);
  assert.ok(MODELS.length <= 3, 'OpenRouter rejects more than 3 models');
  assert.ok(MODELS.every((model) => model.endsWith(':free') || model === 'openrouter/free'));
});

const failures: [name: string, status: number, body: object, expected: RegExp][] = [
  ['a used-up free limit', 429, {}, /busy, or today's free requests are used up/],
  ['a wrong key', 401, { error: { message: 'User not found' } }, /User not found/],
  ['an error inside a successful reply', 200, { error: { message: 'Overloaded' } }, /Overloaded/],
];
for (const [name, status, body, expected] of failures) {
  test(`${name} is explained`, async () => {
    installFakes(() => ({ status, body }));
    storage.openRouterKey = 'key';
    await assert.rejects(suggestPlaylist(video, playlists), expected);
  });
}
