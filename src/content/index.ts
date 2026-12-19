// Adds the Smart Playlist button to video cards and to the watch page.
import { openDialog } from './dialog.ts';
import { el } from './dom.ts';
import { videoIdFromLink } from './video-link.ts';

// When YouTube changes its layout, these are the names to update. `npm run test:live` checks them.
const CARDS = [
  'yt-lockup-view-model',
  'ytd-video-renderer',
  'ytd-playlist-video-renderer',
  'ytd-rich-grid-media',
].join(',');
const WATCH_ACTIONS = 'ytd-watch-metadata #actions';

function createButton(className: string, getVideoId: () => string | null): HTMLButtonElement {
  const button = el('button', {
    className: `ysp-button ${className}`,
    type: 'button',
    title: 'Add to a playlist',
    ariaLabel: 'Add to a playlist',
  });
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('width', '20');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M3 6h12M3 11h12M3 16h7M17 13v8M13 17h8');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2');
  icon.append(path);
  button.append(icon);

  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const videoId = getVideoId();
    if (videoId) openDialog(videoId);
  });
  return button;
}

function cardVideoId(card: Element): string | null {
  for (const link of card.querySelectorAll<HTMLAnchorElement>('a[href*="/watch"]')) {
    const videoId = videoIdFromLink(link.href);
    if (videoId) return videoId;
  }
  return null;
}

// YouTube reuses card elements for other videos, so the ID is read on click, not stored here.
document.addEventListener('mouseover', (event) => {
  const card = (event.target as Element).closest(CARDS);
  if (!card || card.querySelector(':scope > .ysp-card-button') || !cardVideoId(card)) return;
  card.classList.add('ysp-card');
  card.append(createButton('ysp-card-button', () => cardVideoId(card)));
});

let waitForActions: MutationObserver | undefined;

function addWatchButton(): void {
  waitForActions?.disconnect();
  if (location.pathname !== '/watch') return;

  const tryAdd = () => {
    const actions = document.querySelector(WATCH_ACTIONS);
    if (!actions) return false;
    if (!actions.querySelector('.ysp-watch-button')) {
      const currentVideoId = () => new URLSearchParams(location.search).get('v');
      actions.append(createButton('ysp-watch-button', currentVideoId));
    }
    return true;
  };
  if (tryAdd()) return;
  waitForActions = new MutationObserver(() => {
    if (tryAdd()) waitForActions?.disconnect();
  });
  waitForActions.observe(document.body, { childList: true, subtree: true });
}

document.addEventListener('yt-navigate-finish', addWatchButton);
addWatchButton();
