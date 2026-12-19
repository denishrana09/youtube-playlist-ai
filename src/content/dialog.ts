// The "Add to a playlist" dialog. It lives in a shadow root, so YouTube's styles cannot leak in.
import { send, SignedOutError, type Playlist, type VideoOptions } from '../messages.ts';
import styles from './dialog.css';
import { el } from './dom.ts';

const STATE_LABELS = { adding: 'Adding…', added: 'Added ✓', failed: 'Failed, try again' };
type AddState = keyof typeof STATE_LABELS;

export function openDialog(videoId: string): void {
  document.querySelector('ysp-dialog')?.remove();

  const body = el('div');
  const status = el('p', { className: 'status', role: 'status' });
  const close = el('button', { className: 'close', ariaLabel: 'Close' }, '✕');
  const settings = el('button', { className: 'settings' }, 'Settings');
  const heading = el('h2', {}, 'Add to playlists');
  const dialog = el('dialog', { tabIndex: -1 }, close, settings, heading, body, status);
  if (document.documentElement.hasAttribute('dark')) dialog.classList.add('dark');

  const host = document.createElement('ysp-dialog');
  host.attachShadow({ mode: 'open' }).append(el('style', {}, styles), dialog);
  document.body.append(host);

  close.addEventListener('click', () => dialog.close());
  settings.addEventListener('click', () => send('openSettings', {}).catch(showError));
  dialog.addEventListener('close', () => host.remove());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close(); // A click on the backdrop.
  });
  // Otherwise typing a playlist name triggers YouTube's shortcuts, such as K for pause.
  for (const type of ['keydown', 'keypress', 'keyup']) {
    dialog.addEventListener(type, (event) => event.stopPropagation());
  }

  function showError(error: unknown): void {
    status.textContent = error instanceof Error ? error.message : String(error);
    if (error instanceof SignedOutError) showSignIn();
  }

  /** Runs a task with the dialog locked, and shows what went wrong if it fails. */
  async function run(busyText: string, task: () => Promise<void>): Promise<void> {
    status.textContent = busyText;
    body.inert = true;
    dialog.focus(); // Locking drops the focus, and YouTube would then receive the key presses.
    try {
      await task();
      status.textContent = '';
    } catch (error) {
      showError(error);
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
        showOptions(await send('getVideoOptions', { videoId }));
      })
    );
    body.replaceChildren(button);
  }

  function showOptions({ video, playlists }: VideoOptions): void {
    const states = new Map<string, AddState>();
    /** A suggested playlist has two buttons: one on top and one in the list. */
    const buttons = new Map<string, HTMLButtonElement[]>();

    function setState(playlistId: string, state: AddState): void {
      states.set(playlistId, state);
      for (const button of buttons.get(playlistId) ?? []) showState(button, state);
    }

    function showState(button: HTMLButtonElement, state: AddState): void {
      button.dataset.state = state;
      button.querySelector('.state')!.textContent = STATE_LABELS[state];
    }

    function playlistButton(playlist: Playlist): HTMLButtonElement {
      const button = el(
        'button',
        { className: 'playlist' },
        el('span', { className: 'title' }, playlist.title),
        el('span', { className: 'state' }),
        el('span', { className: 'count' }, String(playlist.itemCount))
      );
      button.addEventListener('click', () => add(playlist.id));
      buttons.set(playlist.id, [...(buttons.get(playlist.id) ?? []), button]);
      const state = states.get(playlist.id);
      if (state) showState(button, state);
      return button;
    }

    async function add(playlistId: string): Promise<void> {
      const state = states.get(playlistId);
      if (state === 'adding' || state === 'added') return;
      setState(playlistId, 'adding');
      status.textContent = '';
      try {
        await send('addToPlaylist', { videoId, playlistId });
        setState(playlistId, 'added');
      } catch (error) {
        setState(playlistId, 'failed');
        showError(error);
      }
    }

    /** Creating and adding are separate steps, so a retry never creates the playlist twice. */
    function create(title: string, show: (button: HTMLButtonElement) => void): Promise<void> {
      return run(`Creating "${title}"…`, async () => {
        const playlist = await send('createPlaylist', { title });
        show(playlistButton(playlist));
        add(playlist.id);
      });
    }

    function newPlaylistButton(title: string): HTMLButtonElement {
      const button = el('button', { className: 'playlist new' }, `+ New: ${title}`);
      button.addEventListener('click', () =>
        create(title, (created) => button.replaceWith(created))
      );
      return button;
    }

    // The suggestions get their own reserved place, so the list never moves under the mouse.
    const suggestions = el('div', { className: 'suggestions' }, 'Finding the best matches…');
    const list = el('ul', {}, ...playlists.map((item) => el('li', {}, playlistButton(item))));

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
      create(title, (created) => {
        list.prepend(el('li', {}, created));
        list.scrollTop = 0;
        name.value = '';
      });
    });

    body.replaceChildren(el('p', { className: 'video' }, video.title), suggestions, list, form);

    async function suggest(): Promise<void> {
      suggestions.textContent = 'Finding the best matches…';
      try {
        const answer = await send('suggest', { video, playlists });
        const matches = answer.playlistIds.flatMap((id) =>
          playlists.filter((playlist) => playlist.id === id)
        );
        const found = [
          ...matches.map(playlistButton),
          ...answer.newPlaylistNames.map(newPlaylistButton),
        ];
        suggestions.replaceChildren(...(found.length ? found : ['No good match found.']));
        status.textContent ||= `Suggested by ${answer.model} in ${answer.seconds.toFixed(1)} s`;
      } catch (error) {
        const retry = el('button', { className: 'playlist new' }, 'Try again');
        retry.addEventListener('click', suggest);
        const problem = error instanceof Error ? error.message : String(error);
        suggestions.replaceChildren(el('p', { className: 'problem' }, problem), retry);
      }
    }
    suggest();
  }

  dialog.showModal();
  load();
}
