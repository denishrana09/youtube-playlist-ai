// Settings page: Google sign-in and the OpenRouter key.
import { send, type Channel } from '../messages.ts';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const account = byId('account');
const signInButton = byId<HTMLButtonElement>('sign-in');
const signOutButton = byId<HTMLButtonElement>('sign-out');
const keyInput = byId<HTMLInputElement>('api-key');
const status = byId('status');

function showAccount(channel: Channel | null): void {
  account.textContent = channel ? `Signed in as ${channel.title}` : 'Not signed in';
  signInButton.hidden = channel !== null;
  signOutButton.hidden = channel === null;
}

async function run(task: () => Promise<string>): Promise<void> {
  status.textContent = 'Working…';
  try {
    status.textContent = await task();
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
  }
}

signInButton.addEventListener('click', () =>
  run(async () => {
    showAccount(await send('signIn', {}));
    return 'Signed in.';
  })
);

signOutButton.addEventListener('click', () =>
  run(async () => {
    showAccount(await send('signOut', {}));
    return 'Signed out.';
  })
);

byId<HTMLFormElement>('key-form').addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    const openRouterKey = keyInput.value.trim();
    if (!openRouterKey) {
      await chrome.storage.local.remove('openRouterKey');
      return 'Key removed.';
    }
    await chrome.storage.local.set({ openRouterKey });
    return 'Key saved.';
  });
});

run(async () => {
  const { openRouterKey } = await chrome.storage.local.get('openRouterKey');
  keyInput.value = (openRouterKey as string | undefined) ?? '';
  showAccount(await send('getAccount', {}));
  return '';
});
