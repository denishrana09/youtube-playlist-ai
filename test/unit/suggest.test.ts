import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import {
  buildPrompt,
  firstAnswer,
  parseAnswer,
  suggestPlaylists,
} from '../../src/background/suggest.ts';
import { DEFAULT_MODELS } from '../../src/models.ts';
import { installFakes, signInAs, storage } from './fakes.ts';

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

test('the request shows what is in each playlist, and asks for little thinking', async () => {
  const sent = installFakes(({ url }) =>
    url.hostname === 'openrouter.ai'
      ? { body: { choices: [{ message: { content: answer([1], []) } }] } }
      : {
          body: {
            items: [{ snippet: { title: `Kept in ${url.searchParams.get('playlistId')}` } }],
          },
        }
  );
  signInAs('Me');
  storage.openRouterKey = 'key';
  const suggestion = await suggestPlaylists(video, playlists);
  assert.deepEqual(suggestion.playlistIds, ['A']);
  assert.equal(suggestion.model, DEFAULT_MODELS[0]!.name);
  const request = JSON.parse(sent.at(-1)!.body);
  assert.equal(request.model, DEFAULT_MODELS[0]!.id);
  assert.deepEqual(request.reasoning, { effort: 'low' });
  assert.match(request.messages[1].content, /1\. Databases \(contains: Kept in A\)/);
});

test('the models chosen in settings are used', async () => {
  const content = answer([], []);
  const sent = installFakes(() => ({ body: { choices: [{ message: { content } }] } }));
  storage.openRouterKey = 'key';
  storage.models = [{ id: 'fast/model', name: 'Fast', effort: null }];
  assert.equal((await suggestPlaylists(video, playlists)).model, 'Fast');
  const request = JSON.parse(sent[0]!.body);
  assert.equal(request.model, 'fast/model');
  assert.equal(request.reasoning, undefined);
});

const failures: [name: string, status: number, body: object, expected: RegExp][] = [
  ['a used-up free limit', 429, {}, /^Error: No suggestion: busy, or today's free requests/],
  ['a wrong key', 401, {}, /did not accept your key/],
  ['an empty credit balance', 402, {}, /credit is too low/],
  ['an error inside a successful reply', 200, { error: { message: 'Overloaded' } }, /Overloaded/],
];
for (const [name, status, body, expected] of failures) {
  test(`${name} is explained`, async () => {
    installFakes(() => ({ status, body }));
    storage.openRouterKey = 'key';
    await assert.rejects(suggestPlaylists(video, playlists), expected);
  });
}

/** Three models whose answers the test controls by hand, on a clock that only moves when told. */
function race() {
  mock.timers.enable({ apis: ['setTimeout'] });
  const models = ['one', 'two', 'three'].map((name) => ({ id: name, name, effort: null }));
  const asked: string[] = [];
  const replies: Record<string, PromiseWithResolvers<string>> = {};
  const signals: Record<string, AbortSignal> = {};
  const result = firstAnswer(
    models,
    ({ name }, signal) => {
      asked.push(name);
      signals[name] = signal;
      return (replies[name] = Promise.withResolvers<string>()).promise;
    },
    6000
  );
  return { asked, replies, signals, result };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('a blocked model does not hold up the next one', async (t) => {
  t.after(() => mock.timers.reset());
  const { asked, replies, signals, result } = race();
  mock.timers.tick(5999);
  assert.deepEqual(asked, ['one']);
  mock.timers.tick(1);
  assert.deepEqual(asked, ['one', 'two']);
  replies.two!.resolve('answer');
  assert.equal(await result, 'answer');
  assert.ok(signals.one!.aborted);
  // Stopping the blocked model must not count as a failure that starts the third one.
  replies.one!.reject(new Error('aborted'));
  await settle();
  mock.timers.tick(60_000);
  assert.deepEqual(asked, ['one', 'two']);
});

test('a slow model can still win after the next one has started', async (t) => {
  t.after(() => mock.timers.reset());
  const { replies, result } = race();
  mock.timers.tick(6000);
  replies.one!.resolve('slow but first');
  assert.equal(await result, 'slow but first');
});

test('a failed model is followed by the next one at once', async (t) => {
  t.after(() => mock.timers.reset());
  const { asked, replies, result } = race();
  replies.one!.reject(new Error('busy'));
  await settle();
  assert.deepEqual(asked, ['one', 'two']);
  replies.two!.resolve('answer');
  assert.equal(await result, 'answer');
});

test('when every model fails, the reason of each is given', async (t) => {
  t.after(() => mock.timers.reset());
  const { replies, result } = race();
  const message = 'one: busy.\ntwo: took too long.\nthree: busy.';
  const explained = assert.rejects(result, { message });
  for (const [name, reason] of Object.entries({
    one: 'busy',
    two: 'took too long',
    three: 'busy',
  })) {
    replies[name]!.reject(new Error(reason));
    await settle();
  }
  await explained;
});
