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

const answer = (playlistNumbers: number[], newPlaylistNames: string[]) =>
  JSON.stringify({ playlistNumbers, newPlaylistNames });

test('several playlists and a new one can be suggested together, in the given order', () => {
  assert.deepEqual(parseAnswer(answer([2, 1], ['Indexing']), playlists), {
    playlistIds: ['B', 'A'],
    newPlaylistNames: ['Indexing'],
  });
});

test('numbers that do not exist and repeated numbers are ignored', () => {
  assert.deepEqual(parseAnswer(answer([0, 1, 1, 9], []), playlists).playlistIds, ['A']);
});

test('a new name is dropped when that playlist already exists', () => {
  const { newPlaylistNames } = parseAnswer(answer([], ['react', 'One', 'Two', 'Three']), playlists);
  assert.deepEqual(newPlaylistNames, ['One', 'Two']);
});

test('an answer that is not the agreed JSON gets a clear message', () => {
  for (const reply of ['Databases', '{"playlistNumbers":null}']) {
    assert.throws(() => parseAnswer(reply, playlists), /could not be read/);
  }
});

test('only free models are asked, so a suggestion can never cost money', async () => {
  const content = answer([1], []);
  const sent = installFakes(() => ({ body: { choices: [{ message: { content } }] } }));
  storage.openRouterKey = 'key';
  assert.deepEqual((await suggestPlaylist(video, playlists)).playlistIds, ['A']);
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
