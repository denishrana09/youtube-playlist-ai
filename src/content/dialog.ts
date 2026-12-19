// The "Add to a playlist" dialog. It lives in a shadow root, so YouTube's styles cannot leak in.
import { send, SignedOutError, type Playlist, type VideoOptions } from '../messages.ts';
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

  function playlistButton(playlist: Playlist): HTMLButtonElement {
    const button = el(
      'button',
      { className: 'playlist' },
      el('span', { className: 'title' }, playlist.title),
      el('span', { className: 'count' }, String(playlist.itemCount))
    );
    button.addEventListener('click', () =>
      run(`Adding to "${playlist.title}"…`, async () => {
        await send('addToPlaylist', { videoId, playlistId: playlist.id });
        finish(`Added to "${playlist.title}".`);
      })
    );
    return button;
  }

  function showOptions({ video, playlists }: VideoOptions): void {
    const name = el('input', {
      placeholder: 'New playlist name',
      ariaLabel: 'New playlist name',
      required: true,
      maxLength: 150,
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

    // The suggestion gets its own reserved place, so the list never moves under the mouse.
    const suggestion = el('div', { className: 'suggestion' }, 'Finding the best match…');
    const list = el('ul', {}, ...playlists.map((item) => el('li', {}, playlistButton(item))));
    body.replaceChildren(el('p', { className: 'video' }, video.title), suggestion, list, form);
    status.textContent = '';

    send('suggest', { video, playlists }).then(
      ({ playlistId, newPlaylistNames }) => {
        const match = playlists.find((playlist) => playlist.id === playlistId);
        if (match) {
          const button = playlistButton(match);
          button.append(el('span', { className: 'badge' }, 'Suggested'));
          suggestion.replaceChildren(button);
        } else {
          suggestion.textContent = 'None of your playlists fits. You could create a new one.';
          name.value ||= newPlaylistNames[0] ?? '';
        }
      },
      (error: Error) => {
        suggestion.textContent = error.message;
      }
    );
  }

  dialog.showModal();
  load();
}
