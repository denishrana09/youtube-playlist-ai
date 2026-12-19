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

/** Settings of the fake APIs, kept inside the extension's background worker. */
interface FakeWorld {
  writes: string[];
  failWrites: boolean;
  /** What the AI replies, or null to never reply. */
  aiAnswer: string | null;
}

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
      openRouterKey: 'test-key',
      session: {
        accessToken: 'token',
        refreshToken: 'refresh',
        expiresAt: Date.now() + 3_600_000,
        channel: { id: 'UC1', title: 'Test Channel' },
      },
    });
    const world = globalThis as unknown as FakeWorld;
    world.aiAnswer = '{"playlistNumber":2,"newPlaylistNames":[]}';
    world.writes = [];
    world.failWrites = false;
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
      if (url.hostname === 'openrouter.ai') {
        if (world.aiAnswer === null) return new Promise(() => {});
        return reply({ choices: [{ message: { content: world.aiAnswer } }] });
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

const writes = () => browser.worker.evaluate(() => (globalThis as unknown as FakeWorld).writes);
const dialog = () => page.locator('ysp-dialog dialog');
const openFromWatchPage = () => page.locator('.ysp-watch-button').click();

test('the suggested playlist is shown on top, and a click adds the video', async () => {
  await openFromWatchPage();
  const suggested = dialog().locator('.suggestion button');
  await suggested.waitFor();
  assert.equal(await suggested.innerText(), 'React\n7\nSuggested');
  assert.equal(await dialog().locator('.video').innerText(), '<b>Video</b> main');
  await suggested.click();
  await dialog().getByText('Added to "React".').waitFor();
  assert.deepEqual(await writes(), [
    'playlistItems {"snippet":{"playlistId":"B","resourceId":{"kind":"youtube#video","videoId":"main"}}}',
  ]);
  await dialog().waitFor({ state: 'detached' });
});

test('when the AI never answers, a playlist can still be chosen', async () => {
  await browser.worker.evaluate(() => {
    (globalThis as unknown as FakeWorld).aiAnswer = null;
  });
  await openFromWatchPage();
  await dialog().getByText('Finding the best match…').waitFor();
  await dialog().locator('li').getByText('Databases').click();
  await dialog().getByText('Added to "Databases".').waitFor();
});

test('when no playlist fits, a new name is filled in', async () => {
  await browser.worker.evaluate(() => {
    (globalThis as unknown as FakeWorld).aiAnswer =
      '{"playlistNumber":null,"newPlaylistNames":["Cooking"]}';
  });
  await openFromWatchPage();
  await dialog().getByText('None of your playlists fits.').waitFor();
  assert.equal(await dialog().getByLabel('New playlist name').inputValue(), 'Cooking');
});

test('a failed add says so, and the dialog stays open', async () => {
  await browser.worker.evaluate(() => {
    (globalThis as unknown as FakeWorld).failWrites = true;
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

test('without an OpenRouter key, playlists can still be chosen by hand', async () => {
  await browser.worker.evaluate(() => chrome.storage.local.remove('openRouterKey'));
  await openFromWatchPage();
  await dialog().getByText('Add a free OpenRouter key in settings').waitFor();
  assert.equal(await dialog().locator('li').count(), 2);
});

test('the settings page shows the account, and saves the key on this device only', async () => {
  await page.goto(new URL('/options.html', browser.worker.url()).href);
  await page.getByText('Signed in as Test Channel').waitFor();
  await page.getByLabel('API key').fill('sk-or-new');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Key saved.').waitFor();
  const stored = await browser.worker.evaluate(async () => [
    await chrome.storage.local.get('openRouterKey'),
    await chrome.storage.sync.get(null),
  ]);
  assert.deepEqual(stored, [{ openRouterKey: 'sk-or-new' }, {}]);
});

// Keep this test last: it disconnects the background worker that the other tests use.
test('a page left open while the extension was reloaded asks for a page reload', async () => {
  const disconnected = browser.worker.waitForEvent('close');
  await browser.worker.evaluate(() => chrome.runtime.reload()).catch(() => {});
  await disconnected;
  await openFromWatchPage();
  await dialog().getByText('The extension was updated. Please reload this page.').waitFor();
});
