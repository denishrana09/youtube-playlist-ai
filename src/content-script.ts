// Content script for YouTube Smart Playlist Organizer
console.log('YouTube Smart Playlist Organizer loaded');

// Configuration
const config = {
  selectors: {
    videoThumbnails: '#contents ytd-rich-item-renderer, #contents ytd-grid-video-renderer, #contents ytd-compact-video-renderer',
    watchPageVideo: 'ytd-watch-flexy',
  },
};

// State
let observerActive = false;

// Define interfaces for our data
interface VideoData {
  videoId: string;
  title: string;
  channel: string;
  url: string;
}

interface PlaylistSuggestion {
  existingPlaylist: string | null;
  newPlaylists: string[];
  confidence: number;
}

interface Playlist {
  id: string;
  title: string;
  itemCount: number;
  description: string;
}

// Initialize content script
function initialize(): void {
  console.log('Initializing YouTube Smart Playlist Organizer');
  
  // Check if we're on a YouTube page
  if (!document.location.hostname.includes('youtube.com')) {
    return;
  }
  
  // Start observing for video elements
  setupMutationObserver();
  
  // Process existing videos on the page
  processExistingVideos();

  // Create container for React modals
  createReactContainer();
}

// Setup mutation observer to detect new videos loaded dynamically
function setupMutationObserver(): void {
  if (observerActive) return;
  
  const observer = new MutationObserver(throttle(handleDOMChanges, 500));
  
  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });
  
  observerActive = true;
  console.log('Mutation observer started');
}

// Create container for React components
function createReactContainer(): void {
  // Check if container already exists
  if (document.getElementById('youtube-smart-playlist-root')) return;
  
  // Create new container
  const container = document.createElement('div');
  container.id = 'youtube-smart-playlist-root';
  document.body.appendChild(container);
}

// Handle DOM changes
function handleDOMChanges(): void {
  // Check if we need to process new videos
  processExistingVideos();
}

// Process videos that are already on the page
function processExistingVideos(): void {
  // Handle different page types
  if (document.location.pathname === '/watch') {
    processWatchPage();
  } else {
    processBrowsePage();
  }
}

// Process videos on browse pages (home, search, channel, etc.)
function processBrowsePage(): void {
  const videoElements = document.querySelectorAll(config.selectors.videoThumbnails);
  
  videoElements.forEach((videoElement: Element) => {
    // Skip if already processed
    if ((videoElement as HTMLElement).dataset.smartPlaylistProcessed) return;
    
    try {
      injectButtonToBrowseVideo(videoElement);
      (videoElement as HTMLElement).dataset.smartPlaylistProcessed = 'true';
    } catch (err) {
      console.error('Error processing video element:', err);
    }
  });
}

// Process video on watch page
function processWatchPage(): void {
  const watchPage = document.querySelector(config.selectors.watchPageVideo);
  
  if (!watchPage || (watchPage as HTMLElement).dataset.smartPlaylistProcessed) return;
  
  try {
    injectButtonToWatchPage(watchPage);
    (watchPage as HTMLElement).dataset.smartPlaylistProcessed = 'true';
  } catch (err) {
    console.error('Error processing watch page:', err);
  }
}

// Inject button to video on browse pages
function injectButtonToBrowseVideo(videoElement: Element): void {
  // Get video metadata
  const videoData = extractVideoMetadata(videoElement);
  
  // Create button element
  const button = createSmartPlaylistButton();
  
  // Add click event handler
  button.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    handleSmartPlaylistButtonClick(videoData);
  });
  
  // Find insertion point
  const menuContainer = findOrCreateMenuContainer(videoElement);
  menuContainer.appendChild(button);
}

// Inject button to video on watch page
function injectButtonToWatchPage(watchPageElement: Element): void {
  // Get video metadata
  const videoData = extractWatchPageMetadata();
  
  // Create button element
  const button = createSmartPlaylistButton('Add to Smart Playlist');
  
  // Add click event handler
  button.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    handleSmartPlaylistButtonClick(videoData);
  });
  
  // Find insertion point - below the like/dislike buttons
  const insertionPoint = watchPageElement.querySelector('#actions');
  if (insertionPoint) {
    insertionPoint.appendChild(button);
  }
}

// Extract metadata from a video element
function extractVideoMetadata(videoElement: Element): VideoData {
  // Extract basic metadata from thumbnail
  const titleElement = videoElement.querySelector('#video-title, .title, .style-scope.ytd-rich-grid-media');
  const channelElement = videoElement.querySelector('.ytd-channel-name, #channel-name, #text.ytd-channel-name, .style-scope.ytd-rich-grid-media #channel-name');
  
  const videoId = extractVideoId(videoElement);
  
  return {
    videoId,
    title: titleElement && titleElement.textContent ? titleElement.textContent.trim() : 'Unknown Title',
    channel: channelElement && channelElement.textContent ? channelElement.textContent.trim() : 'Unknown Channel',
    url: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

// Extract metadata from watch page
function extractWatchPageMetadata(): VideoData {
  const videoId = new URLSearchParams(window.location.search).get('v') || '';
  
  // More specific selectors for watch page
  const titleElement = document.querySelector('h1.title, h1.ytd-watch-metadata, h1.style-scope.ytd-watch-metadata');
  const channelElement = document.querySelector('#owner-name a, #owner #text, .ytd-channel-name a');
  
  // Try to get title from document title first (more reliable)
  let title = '';
  if (document.title) {
    // YouTube titles are typically formatted as "Title - YouTube"
    title = document.title.replace(/ - YouTube$/, '').trim();
  }
  
  // Fallback to DOM element if needed
  if (!title && titleElement && titleElement.textContent) {
    title = titleElement.textContent.trim();
  }
  
  // Additional fallback selectors for title
  if (!title) {
    const altTitleElement = document.querySelector('[id="title"] h1, [id="title"] yt-formatted-string, .title.style-scope.ytd-video-primary-info-renderer');
    if (altTitleElement && altTitleElement.textContent) {
      title = altTitleElement.textContent.trim();
    }
  }
  
  const channel = channelElement && channelElement.textContent ? channelElement.textContent.trim() : 
                'Unknown Channel';
  
  console.log('Extracted watch page metadata:', { title, channel, videoId });
  
  return {
    videoId,
    title,
    channel,
    url: window.location.href,
  };
}

// Extract video ID from various sources
function extractVideoId(videoElement: Element): string {
  // Try to get from thumbnail
  const thumbnailElement = videoElement.querySelector('img');
  if (thumbnailElement && thumbnailElement.src) {
    const match = thumbnailElement.src.match(/\/vi\/([^/]+)\//) || 
                 thumbnailElement.src.match(/i\.ytimg\.com\/vi\/([^/]+)\//);
    if (match && match[1]) return match[1];
  }
  
  // Try to get from links
  const linkElement = videoElement.querySelector('a');
  if (linkElement && linkElement.href) {
    const match = linkElement.href.match(/[?&]v=([^&]+)/);
    if (match && match[1]) return match[1];
  }
  
  // Fallback - return empty string
  return '';
}

// Create the smart playlist button
function createSmartPlaylistButton(text = 'Smart Playlist'): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'ytp-smart-playlist-button';
  button.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M4 11a9 9 0 0 1 9 9"></path>
      <path d="M4 4a16 16 0 0 1 16 16"></path>
      <circle cx="5" cy="19" r="2"></circle>
    </svg>
    <span>${text}</span>
  `;
  return button;
}

// Find or create menu container for the button
function findOrCreateMenuContainer(videoElement: Element): Element {
  // Try to find existing menu
  let menuContainer = videoElement.querySelector('.ytd-menu-renderer');
  
  // If not found, create a new container
  if (!menuContainer) {
    menuContainer = document.createElement('div');
    menuContainer.className = 'ytp-smart-playlist-container';
    
    // Find a good place to insert it
    const thumbnail = videoElement.querySelector('#thumbnail');
    if (thumbnail) {
      thumbnail.appendChild(menuContainer);
    } else {
      videoElement.appendChild(menuContainer);
    }
  }
  
  return menuContainer;
}

// Handle button click
function handleSmartPlaylistButtonClick(videoData: VideoData): void {
  console.log('Smart Playlist button clicked for video:', videoData);
  
  try {
    // Send message to background script to handle the AI classification
    chrome.runtime.sendMessage({
      action: 'classifyVideo',
      videoData
    }, response => {
      if (chrome.runtime.lastError) {
        console.error('Error sending message:', chrome.runtime.lastError);
        showNotification('Error contacting extension. Please reload the page and try again.');
        return;
      }

      if (response && response.success) {
        console.log('Classification successful:', response);
        showPlaylistModal(videoData, response.suggestions);
      } else {
        console.error('Classification failed:', response);
        
        // Handle specific error about API key not being set
        if (response && response.error && response.error.includes('API key not set')) {
          showNotification('OpenAI API key not set. Please set it in the extension options.');
        } else {
          showNotification('Failed to classify video. Please try again.');
        }
      }
    });
  } catch (err) {
    console.error('Failed to send message to background script:', err);
    showNotification('Error contacting extension. Please reload the page.');
  }
}

// Show notification
function showNotification(message: string, duration = 3000): void {
  const notification = document.createElement('div');
  notification.className = 'ytp-smart-playlist-notification';
  notification.textContent = message;
  
  document.body.appendChild(notification);
  
  // Remove after duration
  setTimeout(() => {
    if (notification.parentNode) {
      notification.parentNode.removeChild(notification);
    }
  }, duration);
}

// Show playlist modal
function showPlaylistModal(videoData: VideoData, suggestions: PlaylistSuggestion): void {
  // Create modal container if it doesn't exist
  const modalContainer = document.createElement('div');
  modalContainer.className = 'ytp-smart-playlist-modal';
  
  // Create modal content
  const modalContent = document.createElement('div');
  modalContent.className = 'ytp-smart-playlist-modal-content';
  
  // Build modal header
  const modalHeader = document.createElement('div');
  modalHeader.className = 'ytp-smart-playlist-modal-header';
  modalHeader.innerHTML = `
    <h3>Add to Playlist</h3>
    <p>${videoData.title}</p>
  `;
  
  // Initial loading state
  const loadingElement = document.createElement('div');
  loadingElement.className = 'ytp-smart-playlist-loading';
  loadingElement.textContent = 'Loading playlists...';
  
  modalContent.appendChild(modalHeader);
  modalContent.appendChild(loadingElement);
  
  modalContainer.appendChild(modalContent);
  document.body.appendChild(modalContainer);
  
  // Close modal when clicking outside
  modalContainer.addEventListener('click', (e) => {
    if (e.target === modalContainer) {
      removeModal();
    }
  });
  
  try {
    // Load playlists from background script
    chrome.runtime.sendMessage({ action: 'getUserPlaylists' }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Error sending message:', chrome.runtime.lastError);
        loadingElement.textContent = 'Error contacting extension. Please close and try again.';
        return;
      }
      
      if (response && response.success) {
        renderPlaylistOptions(modalContent, videoData, suggestions, response.playlists);
      } else {
        loadingElement.textContent = 'Failed to load playlists. Please try again.';
      }
    });
  } catch (err) {
    console.error('Failed to send message to background script:', err);
    loadingElement.textContent = 'Error contacting extension. Please close and try again.';
  }
}

// Remove modal
function removeModal(): void {
  const modal = document.querySelector('.ytp-smart-playlist-modal');
  if (modal && modal.parentNode) {
    modal.parentNode.removeChild(modal);
  }
}

// Render playlist options
function renderPlaylistOptions(
  container: HTMLElement, 
  videoData: VideoData, 
  suggestions: PlaylistSuggestion, 
  playlists: Playlist[]
): void {
  // Clear loading state
  container.innerHTML = '';
  
  // Rebuild header
  const modalHeader = document.createElement('div');
  modalHeader.className = 'ytp-smart-playlist-modal-header';
  modalHeader.innerHTML = `
    <h3>Add to Playlist</h3>
    <p>${videoData.title}</p>
  `;
  container.appendChild(modalHeader);
  
  // Build playlist list
  const playlistList = document.createElement('ul');
  playlistList.className = 'ytp-smart-playlist-list';
  
  let selectedPlaylistId = '';
  
  // If we have a suggested playlist, select it by default
  if (suggestions.existingPlaylist) {
    const suggestedPlaylist = playlists.find(p => p.title === suggestions.existingPlaylist);
    if (suggestedPlaylist) {
      selectedPlaylistId = suggestedPlaylist.id;
    }
  }
  
  playlists.forEach(playlist => {
    const item = document.createElement('li');
    item.className = `ytp-smart-playlist-item ${playlist.title === suggestions.existingPlaylist ? 'suggested' : ''}`;
    item.dataset.playlistId = playlist.id;
    
    item.innerHTML = `
      <div class="ytp-smart-playlist-item-icon">
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
          <path d="M14 3v4a1 1 0 0 0 1 1h4"></path>
          <path d="M17 21v-2a4 4 0 0 0-4-4H5"></path>
          <path d="M7 11l2-2-2-2"></path>
        </svg>
      </div>
      
      <div class="ytp-smart-playlist-item-details">
        <div class="ytp-smart-playlist-item-title">${playlist.title}</div>
        <div class="ytp-smart-playlist-item-count">${playlist.itemCount} videos</div>
      </div>
      
      ${playlist.title === suggestions.existingPlaylist ? 
        '<div class="ytp-smart-playlist-item-suggested-badge">Suggested</div>' : ''}
    `;
    
    // Add click handler
    item.addEventListener('click', () => {
      // Deselect all
      const selected = playlistList.querySelectorAll('.selected');
      selected.forEach(el => el.classList.remove('selected'));
      
      // Select this one
      item.classList.add('selected');
      selectedPlaylistId = playlist.id;
    });
    
    playlistList.appendChild(item);
  });
  
  container.appendChild(playlistList);
  
  // Add new playlist suggestions if any
  if (suggestions.newPlaylists.length > 0) {
    const suggestionsContainer = document.createElement('div');
    suggestionsContainer.className = 'ytp-smart-playlist-suggestions';
    suggestionsContainer.innerHTML = '<p>Or create a new playlist:</p>';
    
    const pillsContainer = document.createElement('div');
    pillsContainer.className = 'ytp-smart-playlist-new-suggestions';
    
    suggestions.newPlaylists.forEach(name => {
      const pill = document.createElement('button');
      pill.className = 'ytp-smart-playlist-suggestion-pill';
      pill.textContent = name;
      
      pill.addEventListener('click', () => {
        showCreatePlaylistForm(container, videoData, name);
      });
      
      pillsContainer.appendChild(pill);
    });
    
    suggestionsContainer.appendChild(pillsContainer);
    container.appendChild(suggestionsContainer);
  }
  
  // Add footer with buttons
  const footer = document.createElement('div');
  footer.className = 'ytp-smart-playlist-modal-footer';
  
  const cancelButton = document.createElement('button');
  cancelButton.className = 'ytp-smart-playlist-btn ytp-smart-playlist-btn-cancel';
  cancelButton.textContent = 'Cancel';
  cancelButton.addEventListener('click', removeModal);
  
  const createNewButton = document.createElement('button');
  createNewButton.className = 'ytp-smart-playlist-btn ytp-smart-playlist-btn-create-new';
  createNewButton.textContent = 'Create New';
  createNewButton.addEventListener('click', () => {
    showCreatePlaylistForm(container, videoData);
  });
  
  const addButton = document.createElement('button');
  addButton.className = 'ytp-smart-playlist-btn ytp-smart-playlist-btn-add';
  addButton.textContent = 'Add';
  addButton.disabled = !selectedPlaylistId;
  
  addButton.addEventListener('click', () => {
    if (selectedPlaylistId) {
      const playlist = playlists.find(p => p.id === selectedPlaylistId);
      if (playlist) {
        addToPlaylist(videoData, selectedPlaylistId, playlist.title);
      }
    }
  });
  
  footer.appendChild(cancelButton);
  footer.appendChild(createNewButton);
  footer.appendChild(addButton);
  
  container.appendChild(footer);
  
  // If we have a suggested playlist, select it visually
  if (selectedPlaylistId) {
    const suggestedItem = playlistList.querySelector(`[data-playlist-id="${selectedPlaylistId}"]`);
    if (suggestedItem) {
      suggestedItem.classList.add('selected');
    }
  }
}

// Show create playlist form
function showCreatePlaylistForm(container: HTMLElement, videoData: VideoData, suggestedName = ''): void {
  // Clear container
  container.innerHTML = '';
  
  // Rebuild header
  const modalHeader = document.createElement('div');
  modalHeader.className = 'ytp-smart-playlist-modal-header';
  modalHeader.innerHTML = `
    <h3>Create New Playlist</h3>
    <p>${videoData.title}</p>
  `;
  container.appendChild(modalHeader);
  
  // Build form
  const formContainer = document.createElement('div');
  formContainer.className = 'ytp-smart-playlist-create-new';
  
  const formGroup = document.createElement('div');
  formGroup.className = 'ytp-smart-playlist-form-group';
  
  const label = document.createElement('label');
  label.htmlFor = 'new-playlist-name';
  label.textContent = 'Playlist Name';
  
  const input = document.createElement('input');
  input.type = 'text';
  input.id = 'new-playlist-name';
  input.placeholder = 'Enter playlist name';
  input.value = suggestedName;
  
  formGroup.appendChild(label);
  formGroup.appendChild(input);
  formContainer.appendChild(formGroup);
  container.appendChild(formContainer);
  
  // Add footer with buttons
  const footer = document.createElement('div');
  footer.className = 'ytp-smart-playlist-modal-footer';
  
  const backButton = document.createElement('button');
  backButton.className = 'ytp-smart-playlist-btn ytp-smart-playlist-btn-cancel';
  backButton.textContent = 'Back';
  backButton.addEventListener('click', () => {
    showPlaylistModal(videoData, { existingPlaylist: null, newPlaylists: [], confidence: 0 });
  });
  
  const createButton = document.createElement('button');
  createButton.className = 'ytp-smart-playlist-btn ytp-smart-playlist-btn-create';
  createButton.textContent = 'Create & Add';
  createButton.disabled = !suggestedName;
  
  // Update button state based on input
  input.addEventListener('input', () => {
    createButton.disabled = !input.value.trim();
  });
  
  // Auto focus the input
  setTimeout(() => input.focus(), 0);
  
  createButton.addEventListener('click', () => {
    const playlistName = input.value.trim();
    if (playlistName) {
      createPlaylist(videoData, playlistName);
    }
  });
  
  footer.appendChild(backButton);
  footer.appendChild(createButton);
  container.appendChild(footer);
}

// Add video to playlist
function addToPlaylist(videoData: VideoData, playlistId: string, playlistName: string): void {
  try {
    chrome.runtime.sendMessage({
      action: 'addToPlaylist',
      videoData,
      playlistId
    }, response => {
      if (chrome.runtime.lastError) {
        console.error('Error sending message:', chrome.runtime.lastError);
        showNotification('Error contacting extension. Please try again.');
        return;
      }
      
      if (response && response.success) {
        removeModal();
        showNotification(`Added to "${playlistName}" playlist`);
      } else {
        showNotification('Failed to add to playlist. Please try again.');
      }
    });
  } catch (err) {
    console.error('Failed to send message to background script:', err);
    showNotification('Error contacting extension. Please try again.');
  }
}

// Create new playlist
function createPlaylist(videoData: VideoData, playlistName: string): void {
  try {
    chrome.runtime.sendMessage({
      action: 'createPlaylist',
      videoData,
      playlistName
    }, response => {
      if (chrome.runtime.lastError) {
        console.error('Error sending message:', chrome.runtime.lastError);
        showNotification('Error contacting extension. Please try again.');
        return;
      }
      
      if (response && response.success) {
        removeModal();
        showNotification(`Added to new "${playlistName}" playlist`);
      } else {
        showNotification('Failed to create playlist. Please try again.');
      }
    });
  } catch (err) {
    console.error('Failed to send message to background script:', err);
    showNotification('Error contacting extension. Please try again.');
  }
}

// Utility: Throttle function to limit execution frequency
function throttle(func: (this: unknown, ...args: unknown[]) => void, delay: number): (this: unknown, ...args: unknown[]) => void {
  let lastCall = 0;
  return function(this: unknown, ...args: unknown[]): void {
    const now = Date.now();
    if (now - lastCall >= delay) {
      lastCall = now;
      return func.apply(this, args);
    }
  };
}

// Start the content script
initialize(); 