// Checks on today's real YouTube, logged out, that the buttons still appear.
// Run it when buttons go missing. A failure usually means YouTube changed its layout.
import { startBrowser } from './browser.ts';

const PAGES = [
  ['search', 'https://www.youtube.com/results?search_query=typescript+tutorial'],
  ['channel', 'https://www.youtube.com/@YouTube/videos'],
  ['playlist', 'https://www.youtube.com/playlist?list=UUBR8-60-B28hp2BmDPdntcQ'],
  ['watch', 'https://www.youtube.com/watch?v=jNQXAC9IVRw'],
] as const;
const VIDEO_LINK = 'a[href*="/watch?v="]:visible';

const screenshots = process.argv[2];
const { context, close } = await startBrowser();

async function check(name: string, url: string): Promise<string[]> {
  const page = await context.newPage();
  const problems: string[] = [];
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    if (name === 'watch') {
      const button = page.locator('.ysp-watch-button');
      await button.waitFor().catch(() => problems.push('watch: no button under the video'));
    }
    const area = name === 'watch' ? '#related ' : '#primary ';
    const card = page.locator(`${area} :is(yt-lockup-view-model, ytd-video-renderer)`);
    await card.locator(VIDEO_LINK).first().waitFor();
    await card.locator(VIDEO_LINK).first().hover();
    const button = page.locator('.ysp-card-button').first();
    await button
      .waitFor({ timeout: 5000 })
      .catch(() => problems.push(`${name}: no button on a video card`));
    if (screenshots) await page.screenshot({ path: `${screenshots}/live-${name}.png` });
  } catch (error) {
    problems.push(`${name}: ${error instanceof Error ? error.message.split('\n')[0] : error}`);
  }
  return problems;
}

try {
  const problems: string[] = [];
  // One page at a time: hovering needs the page in front.
  for (const [name, url] of PAGES) {
    const found = await check(name, url);
    console.log(found.length ? found.join('\n') : `${name}: ok`);
    problems.push(...found);
  }
  process.exitCode = problems.length ? 1 : 0;
} finally {
  await close();
}
