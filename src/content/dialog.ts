// The "Add to a playlist" dialog. It lives in a shadow root, so YouTube's styles cannot leak in.
import { send, SignedOutError, type VideoOptions } from '../messages.ts';
import styles from './dialog.css';
import { el } from './dom.ts';

export function openDialog(videoId: string): void {
  document.querySelector('ysp-dialog')?.remove();

  const body = el('div');
  const status = el('p', { className: 'status', role: 'status' });
  const close = el('button', { className: 'close', ariaLabel: 'Close' }, '✕');
  const dialog = el('dialog', {}, close, el('h2', {}, 'Add to a playlist'), body, status);
  if (document.documentElement.hasAttribute('dark')) dialog.classList.add('dark');

  const host = document.createElement('ysp-dialog');
  host.attachShadow({ mode: 'open' }).append(el('style', {}, styles), dialog);
  document.body.append(host);

  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => host.remove());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close(); // A click on the backdrop.
  });
  // Otherwise typing a playlist name triggers YouTube's shortcuts, such as K for pause.
  for (const type of ['keydown', 'keypress', 'keyup']) {
    dialog.addEventListener(type, (event) => event.stopPropagation());
  }

  /** Runs a task with the dialog locked, and shows what went wrong if it fails. */
  async function run(busyText: string, task: () => Promise<void>): Promise<void> {
    status.textContent = busyText;
    body.inert = true;
    try {
      await task();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
      if (error instanceof SignedOutError) showSignIn();
    } finally {
      body.inert = false;
    }
  }

  function load(): Promise<void> {
    return run('Loading your playlists…', async () => {
      showOptions(await send('getVideoOptions', { videoId }));
    });
  }

  function showSignIn(): void {
    const button = el('button', { className: 'primary' }, 'Sign in with Google');
    button.addEventListener('click', () =>
      run('Waiting for Google…', async () => {
        await send('signIn', {});
        await load();
      })
    );
    body.replaceChildren(button);
  }

  function finish(message: string): void {
    body.replaceChildren();
    status.textContent = message;
    setTimeout(() => dialog.close(), 1500);
  }

  function showOptions({ video, playlists, suggestion, suggestionNote }: VideoOptions): void {
    const suggested = playlists.find((playlist) => playlist.id === suggestion?.playlistId);
    const ordered = suggested
      ? [suggested, ...playlists.filter((playlist) => playlist !== suggested)]
      : playlists;

    const list = el('ul');
    for (const playlist of ordered) {
      const button = el(
        'button',
        {},
        el('span', { className: 'title' }, playlist.title),
        el('span', { className: 'count' }, String(playlist.itemCount))
      );
      if (playlist === suggested) {
        button.classList.add('suggested');
        button.append(el('span', { className: 'badge' }, 'Suggested'));
      }
      button.addEventListener('click', () =>
        run(`Adding to "${playlist.title}"…`, async () => {
          await send('addToPlaylist', { videoId, playlistId: playlist.id });
          finish(`Added to "${playlist.title}".`);
        })
      );
      list.append(el('li', {}, button));
    }

    const name = el('input', {
      placeholder: 'New playlist name',
      ariaLabel: 'New playlist name',
      required: true,
      maxLength: 150,
      value: suggestion?.newPlaylistNames[0] ?? '',
    });
    const form = el('form', {}, name, el('button', { className: 'primary' }, 'Create and add'));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const title = name.value.trim();
      if (!title) return;
      run(`Creating "${title}"…`, async () => {
        await send('createPlaylist', { videoId, title });
        finish(`Added to new playlist "${title}".`);
      });
    });

    body.replaceChildren(el('p', { className: 'video' }, video.title), list, form);
    status.textContent = suggestionNote ?? '';
  }

  dialog.showModal();
  load();
}
