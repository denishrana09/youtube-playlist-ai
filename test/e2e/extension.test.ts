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
  failAdds: boolean;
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
    world.aiAnswer = '{"playlistNumbers":[2],"newPlaylistNames":[]}';
    world.writes = [];
    world.failAdds = false;
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
      if (url.hostname === 'openrouter.ai') {
        if (world.aiAnswer === null) return new Promise(() => {});
        return reply({ choices: [{ message: { content: world.aiAnswer } }] });
      }
      if (init?.method === 'POST') {
        world.writes.push(`${url.pathname.split('/').pop()} ${init.body}`);
        return world.failAdds && url.pathname.endsWith('/playlistItems')
          ? reply({ error: { message: 'Nope' } }, 403)
          : reply({ id: 'new' });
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
const setAiAnswer = (answer: string | null) =>
  browser.worker.evaluate((value) => {
    (globalThis as unknown as FakeWorld).aiAnswer = value;
  }, answer);
const setFailAdds = (fail: boolean) =>
  browser.worker.evaluate((value) => {
    (globalThis as unknown as FakeWorld).failAdds = value;
  }, fail);
const addTo = (playlistId: string) =>
  `playlistItems {"snippet":{"playlistId":"${playlistId}","resourceId":{"kind":"youtube#video","videoId":"main"}}}`;
const dialog = () => page.locator('ysp-dialog dialog');
const suggestions = () => dialog().locator('.suggestions');
const openFromWatchPage = () => page.locator('.ysp-watch-button').click();

test('a video can be added to several suggested playlists', async () => {
  await setAiAnswer('{"playlistNumbers":[2,1],"newPlaylistNames":[]}');
  await openFromWatchPage();
  const suggested = suggestions().locator('button');
  await suggested.nth(1).waitFor();
  assert.equal(await dialog().locator('.video').innerText(), '<b>Video</b> main');
  assert.deepEqual(await suggested.locator('.title').allInnerTexts(), ['React', 'Databases']);
  for (const title of ['React', 'Databases']) {
    await suggestions().getByRole('button', { name: title }).click();
    await suggestions()
      .getByRole('button', { name: `${title} Added ✓` })
      .waitFor();
    // The same playlist in the list below shows it too, and cannot add the video twice.
    await dialog()
      .locator('li')
      .getByRole('button', { name: `${title} Added ✓` })
      .click();
  }
  assert.deepEqual(await writes(), [addTo('B'), addTo('A')]);
});

test('when the AI never answers, a playlist can still be chosen', async () => {
  await setAiAnswer(null);
  await openFromWatchPage();
  await dialog().getByText('Finding the best matches…').waitFor();
  await dialog().locator('li').getByText('Databases').click();
  await dialog().getByRole('button', { name: 'Databases Added ✓' }).waitFor();
});

test('a suggested new playlist is created once, even when adding the video needs a retry', async () => {
  await setAiAnswer('{"playlistNumbers":[1],"newPlaylistNames":["Cooking"]}');
  await setFailAdds(true);
  await openFromWatchPage();
  await suggestions().getByRole('button', { name: '+ New: Cooking' }).click();
  const created = suggestions().getByRole('button', { name: 'Cooking Failed, try again' });
  await created.waitFor();
  await setFailAdds(false);
  await created.click();
  await suggestions().getByRole('button', { name: 'Cooking Added ✓' }).waitFor();
  const sent = await writes();
  assert.equal(sent.filter((write) => write.startsWith('playlists ')).length, 1);
  assert.deepEqual(sent.slice(1), [addTo('new'), addTo('new')]);
});

test('the list does not move when the suggestions arrive', async () => {
  await setAiAnswer(null);
  await openFromWatchPage();
  await dialog().getByText('Finding the best matches…').waitFor();
  const before = await dialog().locator('ul').boundingBox();
  await page.keyboard.press('Escape');
  await setAiAnswer('{"playlistNumbers":[1,2],"newPlaylistNames":["One","Two"]}');
  await openFromWatchPage();
  await suggestions().locator('button').nth(3).waitFor();
  assert.deepEqual(await dialog().locator('ul').boundingBox(), before);
});

test('a failed add says so, with the reason', async () => {
  await setFailAdds(true);
  await openFromWatchPage();
  await dialog().getByRole('button', { name: 'Databases' }).click();
  await dialog().getByRole('button', { name: 'Databases Failed, try again' }).waitFor();
  await dialog().getByText('YouTube: Nope').waitFor();
  assert.equal(await dialog().getByText('Added ✓').count(), 0);
});

test('typing a new playlist name does not trigger YouTube shortcuts', async () => {
  await openFromWatchPage();
  await dialog().getByLabel('New playlist name').pressSequentially('Kafka');
  assert.equal(await page.evaluate('window.keys'), 0);
  await dialog().getByRole('button', { name: 'Create and add' }).click();
  await dialog().locator('li').first().getByRole('button', { name: 'Kafka Added ✓' }).waitFor();
  // The focus must stay in the dialog, or YouTube would react to the next key.
  await page.keyboard.press('k');
  assert.equal(await page.evaluate('window.keys'), 0);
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
