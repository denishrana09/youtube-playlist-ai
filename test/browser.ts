// Starts an isolated browser with the extension loaded. Never touches your own Chrome profile.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type BrowserContext, type Worker } from 'playwright-core';

const EXTENSION = resolve(import.meta.dirname, '../.test-dist');

export interface ExtensionBrowser {
  context: BrowserContext;
  worker: Worker;
  close: () => Promise<void>;
}

export async function startBrowser(): Promise<ExtensionBrowser> {
  // Fake Google credentials win over .env, so a test can never use the real ones.
  execFileSync(process.execPath, ['build.mjs', '--out', '.test-dist'], {
    cwd: resolve(import.meta.dirname, '..'),
    env: { ...process.env, VITE_OAUTH_CLIENT_ID: 'test', VITE_OAUTH_CLIENT_SECRET: 'test' },
    stdio: 'pipe',
  });
  const profile = mkdtempSync(join(tmpdir(), 'ysp-'));
  const removeProfile = () => rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  try {
    const context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      headless: true,
      viewport: { width: 1400, height: 900 },
      locale: 'en-US',
      args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    });
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const close = async () => {
      await context.close();
      removeProfile();
    };
    return { context, worker, close };
  } catch (error) {
    removeProfile();
    throw error;
  }
}
