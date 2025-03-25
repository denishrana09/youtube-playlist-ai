// Content script for YouTube Smart Playlist Organizer
console.log('YouTube Smart Playlist Organizer loaded');

// Development mode flag for debugging
const DEV_MODE = true; // Set to false for production

// Extend Window interface to include our observer
declare global {
  interface Window {
    ytSmartPlaylistObserver?: MutationObserver;
  }
}

// Configuration
const config = {
  selectors: {
    videoThumbnails: '#contents ytd-rich-item-renderer, #contents ytd-grid-video-renderer, #contents ytd-compact-video-renderer',
    watchPageVideo: 'ytd-watch-flexy',
    watchPageInfoSection: '#above-the-fold, #top-row, ytd-watch-metadata',
    primaryControlsSection: '#primary-button-container, .ytd-watch-metadata',
    subscribeButtonContainer: '#subscribe-button, ytd-subscribe-button-renderer',
    videoInfoControls: '.ytd-video-primary-info-renderer',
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

  // Create container for React modals
  createReactContainer();
  
  // Add navigation listener to clean up when changing pages
  setupNavigationListener();
  
  // Start observing for video elements
  setupMutationObserver();
  
  // Setup retry mechanism for consistent button display
  setupProcessingRetry();
  
  // Process existing videos on the page - initial pass
  processExistingVideos();
  
  // Additional processing attempts with increasing delays
  // This ensures we catch elements that load dynamically
  const retryTimes = [500, 1000, 2000, 3500, 5000];
  retryTimes.forEach(delay => {
    setTimeout(processExistingVideos, delay);
  });
}

// Setup mutation observer to detect new videos loaded dynamically
function setupMutationObserver(): void {
  if (observerActive) return;
  
  // Use a more targeted approach - only observe the main content area
  const mainContent = document.querySelector('#content, #page-manager');
  if (!mainContent) {
    // Fallback to body if we can't find a more specific element
    console.log('Could not find main content element, using body as fallback');
    const observer = new MutationObserver(throttle(handleDOMChanges, 1000)); // Increased throttle time
    
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
    
    // Store the observer reference for potential disconnection later
    window.ytSmartPlaylistObserver = observer;
  } else {
    console.log('Setting up targeted mutation observer');
    const observer = new MutationObserver(throttle(handleDOMChanges, 1000)); // Increased throttle time
    
    observer.observe(mainContent, {
      childList: true,
      subtree: true,
    });
    
    // Store the observer reference for potential disconnection later
    window.ytSmartPlaylistObserver = observer;
  }
  
  observerActive = true;
  console.log('Mutation observer started');
}

// Clean up resources when the page unloads
function cleanup(): void {
  if (window.ytSmartPlaylistObserver) {
    console.log('Disconnecting mutation observer');
    window.ytSmartPlaylistObserver.disconnect();
    observerActive = false;
  }
}

// Add event listener for page unload
window.addEventListener('beforeunload', cleanup);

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
  try {
    // Limit the number of videos we process at once to avoid performance issues
    const maxVideosToProcess = 20;
    const videoElements = document.querySelectorAll(config.selectors.videoThumbnails);
    let processedCount = 0;
    
    for (let i = 0; i < videoElements.length && processedCount < maxVideosToProcess; i++) {
      const videoElement = videoElements[i];
      
      // Skip if already processed
      if ((videoElement as HTMLElement).dataset.smartPlaylistProcessed) continue;
      
      try {
        injectButtonToBrowseVideo(videoElement);
        (videoElement as HTMLElement).dataset.smartPlaylistProcessed = 'true';
        processedCount++;
      } catch (err) {
        console.error('Error processing video element:', err);
      }
    }
    
    // If we have more videos to process, we'll catch them on the next MutationObserver call
    if (videoElements.length > maxVideosToProcess) {
      console.log(`Processed ${processedCount} videos, ${videoElements.length - maxVideosToProcess} more will be processed in subsequent updates`);
    }
  } catch (err) {
    console.error('Error in processBrowsePage:', err);
  }
}

// Process video on watch page
function processWatchPage(): void {
  const watchPage = document.querySelector(config.selectors.watchPageVideo);
  
  if (!watchPage) return;
  
  try {
    // Create and inject a fixed-position button for watch page
    injectButtonToWatchPage();
    
    // Mark as processed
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
  
  // Add custom class for browse page
  button.classList.add('ytp-smart-playlist-browse-button');
  
  // Add click event handler
  button.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    handleSmartPlaylistButtonClick(videoData);
  });
  
  // Find a good place to insert the button
  const thumbnailWrapper = videoElement.querySelector('#thumbnail-container, #thumbnail');
  
  if (thumbnailWrapper) {
    // Create a container for our button
    const buttonContainer = document.createElement('div');
    buttonContainer.className = 'ytp-smart-playlist-thumbnail-overlay';
    buttonContainer.appendChild(button);
    
    // Force position: relative on thumbnail to ensure our container is positioned correctly
    (thumbnailWrapper as HTMLElement).style.position = 'relative';
    
    // Add the button container to the thumbnail
    thumbnailWrapper.appendChild(buttonContainer);
    console.log('Added button to thumbnail overlay');
    return;
  }
  
  // Fallback to the old method if we couldn't find the thumbnail
  const menuContainer = findOrCreateMenuContainer(videoElement);
  menuContainer.appendChild(button);
  console.log('Used fallback method for browse page button');
}

// Inject button to video on watch page with a more reliable approach
function injectButtonToWatchPage(): void {
  // First, remove any existing buttons to avoid duplicates
  removeExistingButtons();
  
  // Check if the button was previously hidden by the user
  const currentVideoId = new URLSearchParams(window.location.search).get('v');
  const hiddenButtons = sessionStorage.getItem('ytSmartPlaylistHiddenButtons') || '';
  const isHiddenForCurrentVideo = hiddenButtons.includes(currentVideoId || '');
  
  // Only continue if the button wasn't manually hidden
  if (isHiddenForCurrentVideo) {
    console.log('Button was manually hidden for this video, not showing');
    return;
  }
  
  // Get video metadata
  const videoData = extractWatchPageMetadata();
  
  // Create button element
  const button = createSmartPlaylistButton();
  button.classList.add('ytp-smart-playlist-watch-button');
  
  // Add click event handler
  button.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    handleSmartPlaylistButtonClick(videoData);
  });
  
  // Create a fixed container for our button that doesn't depend on YouTube's DOM structure
  const buttonContainer = document.createElement('div');
  buttonContainer.id = 'yt-smart-playlist-fixed-button';
  buttonContainer.className = 'yt-smart-playlist-button-container';
  
  // Add close button to allow users to dismiss the button
  const closeButton = document.createElement('button');
  closeButton.className = 'yt-smart-playlist-close-btn';
  closeButton.innerHTML = '&times;'; // × symbol
  closeButton.title = 'Hide';
  closeButton.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    hideWatchPageButton();
  });
  
  // Add elements to container
  buttonContainer.appendChild(closeButton);
  buttonContainer.appendChild(button);
  
  // Add the button container to the document body
  document.body.appendChild(buttonContainer);
  
  // Initially position the button
  positionWatchPageButton();
  
  // Set up an observer to watch for changes that might affect button positioning
  setupWatchPageButtonObserver();
}

// Function to hide the watch page button temporarily
function hideWatchPageButton(): void {
  // Get current video ID
  const currentVideoId = new URLSearchParams(window.location.search).get('v');
  if (!currentVideoId) return;
  
  // Store in session storage to remember this choice for this video
  const hiddenButtons = sessionStorage.getItem('ytSmartPlaylistHiddenButtons') || '';
  sessionStorage.setItem('ytSmartPlaylistHiddenButtons', 
                         hiddenButtons + (hiddenButtons ? ',' : '') + currentVideoId);
  
  // Remove the button from the DOM
  removeExistingButtons();
}

// Remove any existing buttons to avoid duplicates
function removeExistingButtons(): void {
  const existingButtons = document.querySelectorAll('#yt-smart-playlist-fixed-button');
  existingButtons.forEach(button => {
    if (button.parentNode) {
      button.parentNode.removeChild(button);
    }
  });
}

// Position the watch page button in the correct location - simplified positioning
function positionWatchPageButton(): void {
  const buttonContainer = document.getElementById('yt-smart-playlist-fixed-button');
  if (!buttonContainer) return;
  
  // Use simple fixed positioning in the bottom-right corner
  buttonContainer.style.position = 'fixed';
  buttonContainer.style.bottom = '30px';
  buttonContainer.style.right = '30px';
  buttonContainer.style.zIndex = '9000';
  buttonContainer.style.display = 'block';
  
  // Only adjust for fullscreen mode
  if (document.fullscreenElement !== null) {
    buttonContainer.style.bottom = '100px'; // Move higher in fullscreen mode to avoid controls
  }
  
  // Make the button more compact on narrow screens
  if (window.innerWidth < 768) {
    buttonContainer.classList.add('compact-mode');
  } else {
    buttonContainer.classList.remove('compact-mode');
  }
}

// Set up an observer to watch for changes that might affect button positioning
function setupWatchPageButtonObserver(): void {
  // Only observe fullscreen changes and page navigation
  // This reduces the number of times the button is repositioned
  
  // Listen for fullscreen changes only
  document.addEventListener('fullscreenchange', positionWatchPageButton);
  document.addEventListener('webkitfullscreenchange', positionWatchPageButton);
  document.addEventListener('mozfullscreenchange', positionWatchPageButton);
  
  // Window resize (only needed for compact mode)
  window.addEventListener('resize', throttle(() => {
    // Check if we're still on a watch page
    if (document.location.pathname === '/watch') {
      const buttonContainer = document.getElementById('yt-smart-playlist-fixed-button');
      if (buttonContainer) {
        // Only update the compact mode class, not position
        if (window.innerWidth < 768) {
          buttonContainer.classList.add('compact-mode');
        } else {
          buttonContainer.classList.remove('compact-mode');
        }
      }
    }
  }, 250));
  
  // Minimal mutation observer to detect page navigation away from watch page
  const observer = new MutationObserver(throttle(() => {
    // If we navigated away from watch page, remove button
    if (document.location.pathname !== '/watch') {
      removeExistingButtons();
      observer.disconnect();
    }
  }, 250));
  
  // Only observe the html element for changes to the URL
  const html = document.documentElement;
  observer.observe(html, { childList: false, subtree: false, attributes: true, attributeFilter: ['data-url'] });
}

// Extract metadata from a video element
function extractVideoMetadata(videoElement: Element): VideoData {
  // Debug information to help identify DOM structure
  if (DEV_MODE) console.debug('Extracting metadata from element:', videoElement);
  
  // Extract basic metadata from thumbnail with expanded selectors for channel
  const titleElement = videoElement.querySelector('#video-title, .title, .style-scope.ytd-rich-grid-media');
  const channelElement = videoElement.querySelector(
    '.ytd-channel-name, #channel-name, #text.ytd-channel-name, .style-scope.ytd-rich-grid-media #channel-name, ' + 
    'ytd-channel-name a, #byline-container, #metadata #channel-name, .ytd-video-meta-block #channel-name'
  );
  
  const videoId = extractVideoId(videoElement);

  // Get clean title text by filtering out unnecessary content
  let title = 'Unknown Title';
  if (titleElement && titleElement.textContent) {
    // Clean the title - remove timestamps and "Now playing" text
    let rawTitle = titleElement.textContent.trim();
    
    // Debug raw title
    if (DEV_MODE) console.debug('Raw title:', rawTitle);
    
    // Remove timestamps (typically in format of MM:SS or H:MM:SS)
    rawTitle = rawTitle.replace(/\d+:\d+(?::\d+)?\s*(?:Now playing)?\s*/g, '');
    
    // Remove empty lines and bullet points
    rawTitle = rawTitle.replace(/\n+\s*•\s*/g, ' ');
    rawTitle = rawTitle.replace(/\n+/g, ' ');
    
    // Remove view count and time information
    rawTitle = rawTitle.replace(/\s*•\s*\d+K?\s*views\s*\d+\s*years?\s*ago\s*/g, '');
    
    // Final cleanup of multiple spaces
    title = rawTitle.replace(/\s{2,}/g, ' ').trim();
    
    // Debug cleaned title
    if (DEV_MODE) console.debug('Cleaned title:', title);
  } else if (DEV_MODE) {
    console.warn('Could not find title element', videoElement);
  }
  
  // Get clean channel text
  let channel = 'Unknown Channel';
  
  // Try different methods to get the channel name
  if (channelElement && channelElement.textContent) {
    channel = channelElement.textContent.trim();
    if (DEV_MODE) console.debug('Found channel from primary selector:', channel);
  } else {
    // Secondary attempt with a broader search for channel name
    const metadataSection = videoElement.querySelector('#metadata, .metadata, .ytd-video-meta-block');
    if (metadataSection) {
      // Try to find text that might be a channel
      const possibleChannelElements = metadataSection.querySelectorAll('span, yt-formatted-string, a');
      for (const element of possibleChannelElements) {
        const text = element.textContent?.trim();
        // Skip empty text, timestamps and view counts
        if (text && !/^\d+:/.test(text) && !/views|ago/.test(text)) {
          channel = text;
          if (DEV_MODE) console.debug('Found channel from secondary search:', channel, element);
          break;
        }
      }
    } else if (DEV_MODE) {
      console.warn('Could not find metadata section for channel extraction', videoElement);
    }
  }
  
  // Remove any bullet points or other separators from channel name
  channel = channel.replace(/^•\s*|\s*•$/g, '').trim();
  
  const result = {
    videoId,
    title,
    channel,
    url: `https://www.youtube.com/watch?v=${videoId}`,
  };
  
  // Log the final result for debugging
  if (DEV_MODE) console.debug('Final metadata extraction:', result);
  
  return result;
}

// Extract metadata from watch page
function extractWatchPageMetadata(): VideoData {
  const videoId = new URLSearchParams(window.location.search).get('v') || '';
  
  // More specific selectors for watch page
  const titleElement = document.querySelector('h1.title, h1.ytd-watch-metadata, h1.style-scope.ytd-watch-metadata');
  const channelElement = document.querySelector('#owner-name a, #owner #text, .ytd-channel-name a, #channel-name a');
  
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
  
  // Clean up title if it has any common issues
  title = title.replace(/\n+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  
  // Try to get channel - hierarchy of methods
  let channel = 'Unknown Channel';
  
  if (channelElement && channelElement.textContent) {
    channel = channelElement.textContent.trim();
  }
  
  // If channel still not found, try other selectors
  if (channel === 'Unknown Channel') {
    const altChannelElements = [
      document.querySelector('#meta-contents #channel-name, #meta #channel-name, #meta .ytd-channel-name'),
      document.querySelector('.ytd-video-owner-renderer #text'),
      document.querySelector('#upload-info .ytd-channel-name')
    ];
    
    for (const element of altChannelElements) {
      if (element && element.textContent) {
        channel = element.textContent.trim();
        if (channel) break;
      }
    }
  }
  
  // Remove any bullet points or other separators from channel name
  channel = channel.replace(/^•\s*|\s*•$/g, '').trim();
  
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
  // Try to get from data attributes first (most reliable)
  const videoId = videoElement.getAttribute('data-video-id') || 
                 videoElement.getAttribute('video-id') || 
                 videoElement.getAttribute('data-ytid');
                 
  if (videoId) return videoId;
  
  // Try to get from thumbnail
  const thumbnailElement = videoElement.querySelector('img[src*="vi/"], img[src*="hqdefault"], img[src*="mqdefault"], img[src*="sddefault"]');
  if (thumbnailElement && thumbnailElement.getAttribute('src')) {
    const src = thumbnailElement.getAttribute('src') || '';
    const match = src.match(/\/vi\/([^/]+)\//) || 
                 src.match(/i\.ytimg\.com\/vi\/([^/]+)\//) ||
                 src.match(/\/([a-zA-Z0-9_-]{11})\/[a-z]+default\.jpg/);
    if (match && match[1]) return match[1];
  }
  
  // Try to get from links (href attribute)
  const linkElements = videoElement.querySelectorAll('a[href*="watch?v="], a[href*="youtu.be/"]');
  for (const linkElement of linkElements) {
    const href = linkElement.getAttribute('href') || '';
    // Match YouTube watch URLs
    const matchWatch = href.match(/[?&]v=([^&]+)/);
    if (matchWatch && matchWatch[1]) return matchWatch[1];
    
    // Match YouTube short URLs
    const matchShort = href.match(/youtu\.be\/([^?&]+)/);
    if (matchShort && matchShort[1]) return matchShort[1];
  }
  
  // Try to get from any nested elements with video ID
  const nestedElements = videoElement.querySelectorAll('[href*="watch?v="], [data-video-id], [video-id], [data-ytid]');
  for (const element of nestedElements) {
    // Try attributes first
    const dataId = element.getAttribute('data-video-id') || 
                  element.getAttribute('video-id') || 
                  element.getAttribute('data-ytid');
    if (dataId) return dataId;
    
    // Try href
    const href = element.getAttribute('href') || '';
    const matchUrl = href.match(/[?&]v=([^&]+)/) || href.match(/youtu\.be\/([^?&]+)/);
    if (matchUrl && matchUrl[1]) return matchUrl[1];
  }
  
  // If we still don't have an ID, try to extract from any URL-like string in the element
  const innerHTML = videoElement.innerHTML;
  const urlMatch = innerHTML.match(/[?&]v=([a-zA-Z0-9_-]{11})/) || 
                  innerHTML.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/) ||
                  innerHTML.match(/vi\/([a-zA-Z0-9_-]{11})\//);
  
  if (urlMatch && urlMatch[1]) return urlMatch[1];
  
  // Fallback - return empty string
  console.warn('Could not extract video ID', videoElement);
  return '';
}

// Create the smart playlist button
function createSmartPlaylistButton(): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'ytp-smart-playlist-button';
  button.title = 'Add to Smart Playlist';
  
  // Use a more visible icon and style with text label
  button.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="min-width: 16px; margin-right: 6px;">
      <path d="M4 11a9 9 0 0 1 9 9"></path>
      <path d="M4 4a16 16 0 0 1 16 16"></path>
      <circle cx="5" cy="19" r="2"></circle>
    </svg>
    <span>Add to Playlist</span>
  `;
  
  // Add a data attribute for debugging
  button.dataset.smartPlaylistButton = 'true';
  
  return button;
}

// Find or create menu container for the button
function findOrCreateMenuContainer(videoElement: Element): Element {
  // Try to find existing menu
  let menuContainer = videoElement.querySelector('.ytd-menu-renderer, ytd-menu-renderer');
  
  // If not found, create a new container
  if (!menuContainer) {
    menuContainer = document.createElement('div');
    menuContainer.className = 'ytp-smart-playlist-container';
    
    // Find a good place to insert it
    const thumbnail = videoElement.querySelector('#thumbnail');
    if (thumbnail) {
      // Force position: relative on thumbnail to ensure our container is positioned correctly
      (thumbnail as HTMLElement).style.position = 'relative';
      thumbnail.appendChild(menuContainer);
    } else {
      // Alternative insertion point if thumbnail not found
      const videoInfo = videoElement.querySelector('.metadata, #meta, ytd-video-meta-block');
      if (videoInfo) {
        videoInfo.appendChild(menuContainer);
      } else {
        // Last resort - just append to the video element itself
        videoElement.appendChild(menuContainer);
      }
    }
    
    // Add a debug message to ensure it's being created
    console.log('Created new menu container for button');
  } else {
    console.log('Found existing menu container');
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

// Setup listener for navigation events
function setupNavigationListener(): void {
  // Listen for YouTube SPA navigation
  let lastUrl = window.location.href;
  let lastPathname = window.location.pathname;
  
  // Check for URL changes every 500ms
  const intervalId = window.setInterval(() => {
    const currentUrl = window.location.href;
    const currentPathname = window.location.pathname;
    
    // Check if URL changed or if we switched between watch page and other pages
    if (currentUrl !== lastUrl || (currentPathname !== lastPathname && 
        (currentPathname === '/watch' || lastPathname === '/watch'))) {
      
      console.log('Navigation detected', lastPathname, '->', currentPathname);
      lastUrl = currentUrl;
      lastPathname = currentPathname;
      
      // Clean up any open modals
      removeModal();
      
      // Remove existing watch page buttons
      removeExistingButtons();
      
      // Reset processed flags for all videos to allow reprocessing
      document.querySelectorAll('[data-smart-playlist-processed="true"]').forEach((el) => {
        (el as HTMLElement).dataset.smartPlaylistProcessed = 'false';
      });
      
      // Process videos on the new page after delay, with multiple retries
      const retryTimes = [100, 500, 1000, 2000, 3000];
      retryTimes.forEach(delay => {
      setTimeout(() => {
          if (document.location.href === currentUrl) {
        processExistingVideos();
          }
        }, delay);
      });
    }
  }, 500);
  
  // Also listen for YouTube's custom navigation events
  document.addEventListener('yt-navigate-finish', () => {
    console.log('YouTube navigation event detected');
    removeExistingButtons();
    setTimeout(processExistingVideos, 100);
    setTimeout(processExistingVideos, 500);
  });
  
  // Clean up the interval when the page unloads
  window.addEventListener('beforeunload', () => {
    window.clearInterval(intervalId);
  });
}

// Remove modal
function removeModal(): void {
  try {
    const modal = document.querySelector('.ytp-smart-playlist-modal');
    if (modal && modal.parentNode) {
      modal.parentNode.removeChild(modal);
    }
    
    // Remove any notifications as well
    const notifications = document.querySelectorAll('.ytp-smart-playlist-notification');
    notifications.forEach(notification => {
      if (notification.parentNode) {
        notification.parentNode.removeChild(notification);
      }
    });
  } catch (err) {
    console.error('Error removing modal:', err);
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
  
  // If no suggested playlist was found, select the first playlist by default (if available)
  if (!selectedPlaylistId && playlists.length > 0) {
    selectedPlaylistId = playlists[0].id;
  }
  
  playlists.forEach(playlist => {
    const item = document.createElement('li');
    const isSelected = playlist.id === selectedPlaylistId;
    item.className = `ytp-smart-playlist-item ${playlist.title === suggestions.existingPlaylist ? 'suggested' : ''} ${isSelected ? 'selected' : ''}`;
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
      
      // Make sure the Add button is enabled
      const addButton = container.querySelector('.ytp-smart-playlist-btn-add') as HTMLButtonElement;
      if (addButton) {
        addButton.disabled = false;
      }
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
  let timeoutId: number | null = null;
  
  return function(this: unknown, ...args: unknown[]): void {
    const now = Date.now();
    const remaining = delay - (now - lastCall);
    
    // If it's been long enough since the last call
    if (remaining <= 0) {
      lastCall = now;
      
      // Clear any pending calls
      if (timeoutId) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
      
      func.apply(this, args);
    } else if (!timeoutId) {
      // Schedule a call for the remaining time
      timeoutId = window.setTimeout(() => {
        lastCall = Date.now();
        timeoutId = null;
        func.apply(this, args);
      }, remaining);
    }
  };
}

// Setup retry for processing videos
function setupProcessingRetry(): void {
  // Set up more aggressive retries for watch page buttons
  if (document.location.pathname === '/watch') {
    // Try multiple times with increasing delays
    const retryTimes = [500, 1000, 2000, 3000, 5000];
    
    retryTimes.forEach(delay => {
    setTimeout(() => {
        // Only process if we're still on a watch page
        if (document.location.pathname === '/watch') {
      const watchPage = document.querySelector(config.selectors.watchPageVideo);
          const existingButton = document.getElementById('yt-smart-playlist-fixed-button');
          
          // Only create a new button if one doesn't already exist
          if (watchPage && !existingButton) {
            console.log(`Retrying watch page button insertion after ${delay}ms`);
        processWatchPage();
          } else if (existingButton) {
            // If button exists, make sure it's positioned correctly
            positionWatchPageButton();
      }
        }
      }, delay);
    });
  }
}

// Start the content script
initialize(); 