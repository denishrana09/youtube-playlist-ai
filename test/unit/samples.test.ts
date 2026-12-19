import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSampleTitles } from '../../src/background/samples.ts';
import { installFakes, signInAs } from './fakes.ts';

const playlist = (id: string, itemCount: number) => ({ id, title: id, itemCount });
const items = (...titles: string[]) => ({
  body: { items: titles.map((title) => ({ snippet: { title } })) },
});

test('only new and changed playlists are read again', async () => {
  const sent = installFakes(({ url }) => items(`In ${url.searchParams.get('playlistId')}`));
  signInAs('Me');
  const first = await getSampleTitles([playlist('A', 1), playlist('B', 1), playlist('Empty', 0)]);
  assert.deepEqual(first, { A: ['In A'], B: ['In B'] });
  assert.equal(sent.length, 2);
  await getSampleTitles([playlist('A', 1), playlist('B', 2)]);
  assert.deepEqual(
    sent.slice(2).map(({ url }) => url.searchParams.get('playlistId')),
    ['B']
  );
});

test('an unreadable playlist does not affect the others, and is tried again later', async () => {
  let broken = true;
  installFakes(({ url }) =>
    broken && url.searchParams.get('playlistId') === 'A' ? { status: 500 } : items('Video')
  );
  signInAs('Me');
  const playlists = [playlist('A', 1), playlist('B', 1)];
  assert.deepEqual(await getSampleTitles(playlists), { B: ['Video'] });
  broken = false;
  assert.deepEqual(await getSampleTitles(playlists), { A: ['Video'], B: ['Video'] });
});

test('removed videos are left out', async () => {
  installFakes(() => items('Deleted video', 'Real', 'Private video'));
  signInAs('Me');
  assert.deepEqual(await getSampleTitles([playlist('A', 3)]), { A: ['Real'] });
});
