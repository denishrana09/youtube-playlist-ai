// Starts an isolated browser with the extension loaded. Never touches your own Chrome profile.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type BrowserContext, type Worker } from 'playwright-core';

export interface ExtensionBrowser {
  context: BrowserContext;
  worker: Worker;
  close: () => Promise<void>;
}

export async function startBrowser(): Promise<ExtensionBrowser> {
  // Everything lives in its own temporary folder, so several runs can happen at the same time.
  const folder = mkdtempSync(join(tmpdir(), 'ysp-'));
  const extension = join(folder, 'extension');
  const cleanUp = () => rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  try {
    // Fake Google credentials win over .env, so a test can never use the real ones.
    execFileSync(process.execPath, ['build.mjs', '--out', extension], {
      cwd: resolve(import.meta.dirname, '..'),
      env: { ...process.env, VITE_OAUTH_CLIENT_ID: 'test', VITE_OAUTH_CLIENT_SECRET: 'test' },
      stdio: 'pipe',
    });
    const context = await chromium.launchPersistentContext(join(folder, 'profile'), {
      channel: 'chromium',
      headless: true,
      viewport: { width: 1400, height: 900 },
      locale: 'en-US',
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const close = async () => {
      await context.close();
      cleanUp();
    };
    return { context, worker, close };
  } catch (error) {
    cleanUp();
    throw error;
  }
}
