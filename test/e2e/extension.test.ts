// Drives the real built extension in a real browser, against a fake YouTube page and fake APIs.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import type { Page } from 'playwright-core';
import { startBrowser, type ExtensionBrowser } from '../browser.ts';

const PAGE = `<!doctype html><html><body>
  <yt-lockup-view-model id="video" style="display:block;height:100px">
    <a href="/watch?v=card1">A video</a></yt-lockup-view-model>
  <yt-lockup-view-model id="mix" style="display:block;height:100px">
    <a href="/watch?v=card2&list=RDcard2&start_radio=1">A mix</a></yt-lockup-view-model>
  <ytd-watch-metadata><div id="actions"></div></ytd-watch-metadata>
  <script>window.keys = 0; document.addEventListener('keydown', () => window.keys++);</script>
</body></html>`;

let browser: ExtensionBrowser;
let page: Page;

before(async () => {
  browser = await startBrowser();
  await browser.context.route('https://www.youtube.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: PAGE })
  );
});
after(() => browser?.close());

beforeEach(async () => {
  await page?.close();
  await browser.worker.evaluate(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.local.set({
      openaiApiKey: 'test-key',
      session: {
        accessToken: 'token',
        refreshToken: 'refresh',
        expiresAt: Date.now() + 3_600_000,
        channel: { id: 'UC1', title: 'Test Channel' },
      },
    });
    const world = globalThis as unknown as { writes: string[]; failWrites: boolean };
    world.writes = [];
    world.failWrites = false;
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
      if (url.hostname === 'api.openai.com') {
        const content = '{"playlistNumber":2,"newPlaylistNames":[]}';
        return reply({ choices: [{ message: { content } }] });
      }
      if (init?.method === 'POST') {
        world.writes.push(`${url.pathname.split('/').pop()} ${init.body}`);
        return world.failWrites ? reply({ error: { message: 'Nope' } }, 403) : reply({ id: 'new' });
      }
      if (url.pathname.endsWith('/videos')) {
        const title = `<b>Video</b> ${url.searchParams.get('id')}`;
        return reply({ items: [{ snippet: { title, channelTitle: 'C', description: '' } }] });
      }
      const playlist = (id: string, title: string) => ({
        id,
        snippet: { title },
        contentDetails: { itemCount: 7 },
      });
      return reply({ items: [playlist('A', 'Databases'), playlist('B', 'React')] });
    };
  });
  page = await browser.context.newPage();
  await page.goto('https://www.youtube.com/watch?v=main');
});

const writes = () =>
  browser.worker.evaluate(() => (globalThis as unknown as { writes: string[] }).writes);
const dialog = () => page.locator('ysp-dialog dialog');
const openFromWatchPage = () => page.locator('.ysp-watch-button').click();

test('the suggested playlist comes first, and a click adds the video', async () => {
  await openFromWatchPage();
  const first = dialog().locator('li button').first();
  await first.waitFor();
  assert.equal(await first.innerText(), 'React\n7\nSuggested');
  assert.equal(await dialog().locator('.video').innerText(), '<b>Video</b> main');
  await first.click();
  await dialog().getByText('Added to "React".').waitFor();
  assert.deepEqual(await writes(), [
    'playlistItems {"snippet":{"playlistId":"B","resourceId":{"kind":"youtube#video","videoId":"main"}}}',
  ]);
  await dialog().waitFor({ state: 'detached' });
});

test('a failed add says so, and the dialog stays open', async () => {
  await browser.worker.evaluate(() => {
    (globalThis as unknown as { failWrites: boolean }).failWrites = true;
  });
  await openFromWatchPage();
  await dialog().getByRole('button', { name: 'Databases' }).click();
  await dialog().getByText('YouTube: Nope').waitFor();
  assert.equal(
    await dialog()
      .getByText(/^Added/)
      .count(),
    0
  );
});

test('typing a new playlist name does not trigger YouTube shortcuts', async () => {
  await openFromWatchPage();
  await dialog().getByLabel('New playlist name').pressSequentially('Kafka');
  assert.equal(await page.evaluate('window.keys'), 0);
  await dialog().getByRole('button', { name: 'Create and add' }).click();
  await dialog().getByText('Added to new playlist "Kafka".').waitFor();
  assert.equal((await writes()).length, 2);
});

test('hovering a video card shows a button for that video, but not on a mix', async () => {
  await page.locator('#mix').hover();
  await page.locator('#video').hover();
  assert.equal(await page.locator('#mix .ysp-button').count(), 0);
  await page.locator('#video .ysp-button').click();
  await dialog().getByText('<b>Video</b> card1').waitFor();
});

test('the watch button follows the page to the next video, without a duplicate', async () => {
  await page.evaluate(() => {
    history.pushState({}, '', '/watch?v=next');
    document.dispatchEvent(new CustomEvent('yt-navigate-finish'));
  });
  assert.equal(await page.locator('.ysp-watch-button').count(), 1);
  await openFromWatchPage();
  await dialog().getByText('<b>Video</b> next').waitFor();
});

test('when signed out, the dialog offers to sign in', async () => {
  await browser.worker.evaluate(() => chrome.storage.local.remove('session'));
  await openFromWatchPage();
  await dialog().getByRole('button', { name: 'Sign in with Google' }).waitFor();
});

test('without an OpenAI key, playlists can still be chosen by hand', async () => {
  await browser.worker.evaluate(() => chrome.storage.local.remove('openaiApiKey'));
  await openFromWatchPage();
  await dialog().getByText('Add an OpenAI key in settings').waitFor();
  assert.equal(await dialog().locator('li').count(), 2);
});

test('the settings page shows the account, and saves the key on this device only', async () => {
  await page.goto(new URL('/options.html', browser.worker.url()).href);
  await page.getByText('Signed in as Test Channel').waitFor();
  await page.getByLabel('API key').fill('sk-new');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Key saved.').waitFor();
  const stored = await browser.worker.evaluate(async () => [
    await chrome.storage.local.get('openaiApiKey'),
    await chrome.storage.sync.get(null),
  ]);
  assert.deepEqual(stored, [{ openaiApiKey: 'sk-new' }, {}]);
});
