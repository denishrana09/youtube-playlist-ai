// Background script for YouTube Smart Playlist Organizer

// Constants
const YOUTUBE_API_BASE_URL = 'https://www.googleapis.com/youtube/v3';
const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';
const DEV_MODE = true; // Set to false in production to use actual OpenAI API

// Interface for playlists
interface Playlist {
  id: string;
  title: string;
}

// Define interfaces for our data
interface VideoData {
  videoId: string;
  title: string;
  channel: string;
  url: string;
  description?: string;
  tags?: string[];
  channelId?: string;
  channelDescription?: string;
}

interface PlaylistSuggestion {
  existingPlaylist: string | null;
  newPlaylists: string[];
  confidence: number;
}

// YouTube API response interfaces
interface YouTubeVideoSnippet {
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  tags?: string[];
  categoryId: string;
}

interface YouTubeVideo {
  id: string;
  snippet: YouTubeVideoSnippet;
}

interface YouTubeVideoListResponse {
  items: YouTubeVideo[];
  error?: {
    code: number;
    message: string;
  };
}

interface YouTubeChannelSnippet {
  title: string;
  description: string;
}

interface YouTubeChannel {
  id: string;
  snippet: YouTubeChannelSnippet;
}

interface YouTubeChannelListResponse {
  items: YouTubeChannel[];
  error?: {
    code: number;
    message: string;
  };
}

// Interfaces for YouTube API responses
interface YouTubePlaylistSnippet {
  title: string;
  description: string;
}

interface YouTubePlaylistContentDetails {
  itemCount: number;
}

interface YouTubePlaylist {
  id: string;
  snippet: YouTubePlaylistSnippet;
  contentDetails: YouTubePlaylistContentDetails;
}

// Interfaces for YouTube API responses
interface YouTubePlaylistItemSnippet {
  title: string;
  description: string;
  publishedAt: string;
  channelId: string;
  channelTitle: string;
  playlistId: string;
  position: number;
  resourceId: {
    kind: string;
    videoId: string;
  };
  thumbnails?: {
    default?: { url: string; width: number; height: number };
    medium?: { url: string; width: number; height: number };
    high?: { url: string; width: number; height: number };
    standard?: { url: string; width: number; height: number };
    maxres?: { url: string; width: number; height: number };
  };
}

interface YouTubePlaylistItem {
  kind: string;
  id: string;
  snippet: YouTubePlaylistItemSnippet;
}

// Define interface for auth status response
interface AuthStatusResponse {
  isAuthenticated: boolean;
  chromeSignedIn: boolean;
  message: string;
  error?: string;
  success?: boolean;
  isLoggedIn?: boolean; // For backward compatibility
}

// Interface for generic success/error response
interface BasicResponse {
  success: boolean;
  error?: string;
}

// Interface for playlist items response
interface PlaylistItemsResponse {
  success: boolean;
  items?: YouTubePlaylistItem[];
  error?: string;
}

// Interface for playlist update operation result
interface PlaylistOperationResult {
  success: boolean;
  error?: string;
  playlistId?: string;
  videoId?: string;
}

// Interface for playlist update response
interface PlaylistUpdateResponse {
  success: boolean;
  results?: PlaylistOperationResult[];
  error?: string;
}

// Interface for playlist creation result
interface PlaylistCreationResult {
  playlist: YouTubePlaylist;
  addResult: PlaylistOperationResult;
}

// OAuth Functions

// Function to get a token (handles interactive prompt)
function getAuthTokenInteractive(): Promise<string> {
  return new Promise((resolve, reject) => {
    console.log('Requesting auth token interactively...');
    
    // Define auth parameters specifically for YouTube
    const authParams = {
      interactive: true,
      scopes: ['https://www.googleapis.com/auth/youtube.force-ssl']
    };
    
    chrome.identity.getAuthToken(authParams, (token) => {
      if (chrome.runtime.lastError) {
        const errorMessage = chrome.runtime.lastError.message || 'Unknown error';
        console.error('getAuthTokenInteractive Error:', errorMessage);
        
        // Special handling for "The user is not signed in" error
        if (errorMessage.includes('not signed in')) {
          console.error('User is not signed in to Chrome. Please sign in to Chrome first and try again.');
          reject(new Error('Please sign in to Chrome before authenticating. Open Chrome settings and add your account.'));
        }
        // Specific handling for common OAuth errors
        else if (errorMessage.includes('not authorized') || 
            errorMessage.includes('OAuth2 not granted') ||
            errorMessage.includes('The user did not approve access')) {
          console.warn('User denied access or app not verified. Try clicking "Advanced" and then "Go to {app name}" in the consent screen.');
          reject(new Error('User denied access. If you see "Google hasn\'t verified this app" message, click Advanced and proceed anyway.'));
        } else {
          reject(new Error(errorMessage));
        }
      } else if (!token) {
        console.error('getAuthTokenInteractive Error: No token returned but no error present');
        reject(new Error('Failed to get auth token. No token was returned.'));
      } else {
        console.log('Auth token obtained interactively successfully.');
        resolve(token);
      }
    });
  });
}

// Function to try getting a cached token silently
function getAuthTokenSilent(): Promise<string | null> {
  return new Promise((resolve) => { // Doesn't reject, just resolves with null on failure
    // Use the same scopes to ensure consistency
    const authParams = {
      interactive: false,
      scopes: ['https://www.googleapis.com/auth/youtube.force-ssl']
    };
    
    chrome.identity.getAuthToken(authParams, (token) => {
      if (chrome.runtime.lastError || !token) {
        // Silently ignore errors like "requires user interaction"
        console.log('Silent token fetch failed or no token cached:', chrome.runtime.lastError?.message);
        resolve(null);
      } else {
        console.log('Auth token obtained silently from cache.');
        resolve(token);
      }
    });
  });
}

// Function to remove a cached token (useful when a token becomes invalid)
function removeCachedAuthToken(token?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!token) {
      // If no token is provided, try to get one silently
      getAuthTokenSilent()
        .then(silentToken => {
          if (!silentToken) {
            resolve(); // No token to remove, resolve gracefully
            return;
          }
          
          // Remove the token
          chrome.identity.removeCachedAuthToken({ token: silentToken }, () => {
            if (chrome.runtime.lastError) {
              reject(chrome.runtime.lastError);
            } else {
              // Also revoke token access
              revokeToken(silentToken)
                .then(() => resolve())
                .catch(reject);
            }
          });
        })
        .catch(() => {
          // Error getting token silently, resolve gracefully
          resolve();
        });
    } else {
      // Token was provided, remove it
      chrome.identity.removeCachedAuthToken({ token }, () => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
        } else {
          // Also revoke token access
          revokeToken(token)
            .then(() => resolve())
            .catch(reject);
        }
      });
    }
  });
}

// Function to revoke a token
function revokeToken(token: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const revokeUrl = `https://accounts.google.com/o/oauth2/revoke?token=${token}`;
    
    fetch(revokeUrl)
      .then(() => {
        console.log('Token access revoked successfully');
        resolve();
      })
      .catch(error => {
        console.error('Error revoking token:', error);
        reject(error);
      });
  });
}

// Function to make an authenticated API call to YouTube
async function fetchWithAuth<T>(url: string, options: { method?: string; body?: Record<string, unknown> } = {}): Promise<T> {
  try {
    const token = await getAuthTokenSilent();
    if (!token) {
      throw new Error('Authentication required');
    }

    // Set up headers with OAuth token
    const headers = new Headers({
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    });

    const fetchOptions: RequestInit = {
      method: options.method || 'GET',
      headers: headers,
    };

    // Handle body if present
    if (options.body) {
      fetchOptions.body = JSON.stringify(options.body);
    }

    // Make the API call
    const response = await fetch(url, fetchOptions);

    // Handle specific response codes
    if (!response.ok) {
      console.error(`API Error: ${response.status} ${response.statusText}`);
      
      // Handle auth errors specifically
      if (response.status === 401) {
        console.log('Unauthorized - token may be invalid');
        
        // Remove the potentially bad token from cache
        await removeCachedAuthToken(token);
        
        throw new Error(`Authentication error (${response.status}). Please try the action again.`);
      }
      
      let errorText = '';
      try {
        const errorData = await response.json();
        errorText = errorData.error?.message || JSON.stringify(errorData);
      } catch {
        errorText = response.statusText;
      }
      
      throw new Error(`YouTube API error (${response.status}): ${errorText}`);
    }

    // Handle 204 No Content responses
    if (response.status === 204) {
      return null as unknown as T;
    }

    return await response.json() as T;
  } catch (error) {
    console.error('Error fetching with auth:', error);
    throw error;
  }
}

// Initialize extension
chrome.runtime.onInstalled.addListener(() => {
  console.log('YouTube Smart Playlist Organizer installed');
  console.log('DEV_MODE:', DEV_MODE ? 'enabled (using dummy classification)' : 'disabled (using OpenAI)');

  // Set default settings if not already set
  chrome.storage.sync.get(['openaiApiKey', 'defaultPlaylists'], (result) => {
    if (!result.defaultPlaylists) {
      chrome.storage.sync.set({
        defaultPlaylists: [
          'Learning',
          'Entertainment',
          'Music',
          'Fitness',
          'Cooking',
          'Technology',
        ],
      });
    }
  });
});

// Handle auth status check
function checkAuthStatus(sendResponse: (response: AuthStatusResponse) => void): void {
  console.log('Auth status check initiated');
  
  // First check if user is signed into Chrome
  checkChromeSignIn()
    .then(isSignedIn => {
      if (!isSignedIn) {
        console.warn('User is not signed into Chrome');
        sendResponse({ 
          isAuthenticated: false, 
          chromeSignedIn: false,
          message: 'Please sign in to Chrome before authenticating' 
        });
        return;
      }
      
      // User is signed into Chrome, now check for YouTube auth
      getAuthTokenSilent()
        .then(token => {
          const isAuthenticated = !!token;
          console.log(`Auth status: ${isAuthenticated ? 'Authenticated' : 'Not authenticated'}`);
          
          sendResponse({ 
            isAuthenticated, 
            chromeSignedIn: true,
            message: isAuthenticated ? 'Authenticated with YouTube' : 'Not authenticated with YouTube',
            success: true,
            isLoggedIn: isAuthenticated // For backward compatibility
          });
        })
        .catch(error => {
          console.error('Error checking auth status:', error);
          sendResponse({ 
            isAuthenticated: false, 
            chromeSignedIn: true,
            error: error instanceof Error ? error.message : String(error),
            message: 'Error checking authentication status',
            success: false,
            isLoggedIn: false // For backward compatibility
          });
        });
    })
    .catch(error => {
      console.error('Error checking Chrome sign-in:', error);
      sendResponse({ 
        isAuthenticated: false, 
        chromeSignedIn: false,
        error: error instanceof Error ? error.message : String(error),
        message: 'Error checking Chrome sign-in status',
        success: false,
        isLoggedIn: false // For backward compatibility
      });
    });
}

// Message listener for background operations
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('Background message received:', message.action);

  // Handle message types
  switch (message.action) {
    case 'fetchPlaylistItems':
      handleFetchPlaylistItems(message.playlistId, sendResponse);
      return true; // Keep channel open for async response

    case 'updatePlaylistItems':
      handleUpdatePlaylistItems(message.playlistId, message.updates, sendResponse);
      return true; // Keep channel open for async response

    case 'getAuthStatus':
      handleGetAuthStatus(sendResponse);
      return true; // Keep channel open for async response

    case 'login':
      handleLogin(sendResponse);
      return true; // Keep channel open for async response

    case 'logout':
      handleLogout(sendResponse);
      return true; // Keep channel open for async response
      
    case 'getUserPlaylists':
      handleGetUserPlaylists(sendResponse);
      return true; // Keep channel open for async response
      
    case 'fetchVideoData':
      handleFetchVideoData(message.videoId, sendResponse);
      return true; // Keep channel open for async response
      
    case 'classifyVideo':
      handleClassifyVideo(message.videoData, sendResponse);
      return true; // Keep channel open for async response
      
    case 'createPlaylist':
      handleCreatePlaylist(message.playlistName, message.videoData, sendResponse);
      return true; // Keep channel open for async response
      
    case 'addToPlaylist':
      handleAddToPlaylist(message.videoData, message.playlistId, sendResponse);
      return true; // Keep channel open for async response

    default:
      console.warn('Unknown message action:', message.action);
      sendResponse({ success: false, error: 'Unknown action' });
  }
});

// Get user's YouTube playlists using OAuth
async function getUserPlaylists(): Promise<Playlist[]> {
  try {
    const url = `${YOUTUBE_API_BASE_URL}/playlists?part=snippet&mine=true&maxResults=50`;
    const response = await fetchWithAuth<{ items: YouTubePlaylist[] }>(url);
    
    if (!response.items) {
      return [];
    }
    
    // Transform the response into our Playlist interface
    return response.items.map(item => ({
      id: item.id,
      title: item.snippet.title
    }));
  } catch (error) {
    console.error('Error fetching playlists:', error);
    throw error;
  }
}

// Function to add a video to a playlist
async function addVideoToPlaylist(videoId: string, playlistId: string): Promise<PlaylistOperationResult> {
  try {
    const url = 'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet';
    const body = {
      snippet: {
        playlistId: playlistId,
        resourceId: {
          kind: 'youtube#video',
          videoId: videoId
        }
      }
    };

    await fetchWithAuth(url, { method: 'POST', body });
    
    return {
      success: true,
      playlistId,
      videoId
    };
  } catch (error) {
    console.error('Error adding video to playlist:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
      playlistId,
      videoId
    };
  }
}

// For debugging
console.log('Background script loaded with OAuth support');

// Export the getPlaylistItems function to avoid the linter error
export async function getPlaylistItems(playlistId: string): Promise<YouTubePlaylistItem[]> {
  try {
    const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${playlistId}&maxResults=50`;
    
    const response = await fetchWithAuth<{items: YouTubePlaylistItem[]}>(url);
    
    return response.items || [];
  } catch (error) {
    console.error('Error fetching playlist items:', error);
    return [];
  }
}

// Function to handle getting authentication status
function handleGetAuthStatus(sendResponse: (response: AuthStatusResponse) => void): void {
  checkAuthStatus(sendResponse);
}

// Function to clear all cached auth tokens
function clearAllCachedAuthTokens(): Promise<void> {
  return new Promise((resolve, reject) => {
    console.log('Clearing all cached auth tokens...');
    chrome.identity.clearAllCachedAuthTokens(() => {
      if (chrome.runtime.lastError) {
        console.error('Error clearing all cached auth tokens:', chrome.runtime.lastError);
        reject(chrome.runtime.lastError);
      } else {
        console.log('All cached auth tokens cleared successfully');
        resolve();
      }
    });
  });
}

// Check if the user is signed into Chrome
function checkChromeSignIn(): Promise<boolean> {
  return new Promise((resolve) => {
    // Try to get Chrome identity information
    try {
      // This only works if the user is signed in
      chrome.identity.getProfileUserInfo((userInfo) => {
        if (chrome.runtime.lastError) {
          console.error('Error checking Chrome sign-in:', chrome.runtime.lastError);
          resolve(false);
          return;
        }
        
        const isSignedIn = !!userInfo && !!userInfo.email && userInfo.email.length > 0;
        console.log('Chrome sign-in status:', isSignedIn ? 'Signed in' : 'Not signed in');
        if (isSignedIn) {
          console.log('User email:', userInfo.email);
        }
        resolve(isSignedIn);
      });
    } catch (error) {
      console.error('Exception checking Chrome sign-in:', error);
      resolve(false);
    }
  });
}

// Function to handle login requests
function handleLogin(sendResponse: (response: BasicResponse) => void): void {
  console.log('Login request received');
  
  // First check if the user is signed into Chrome
  checkChromeSignIn()
    .then(isSignedIn => {
      if (!isSignedIn) {
        console.error('User is not signed into Chrome');
        sendResponse({ 
          success: false, 
          error: 'Please sign in to Chrome before authenticating. Open Chrome settings and add your account.'
        });
        return;
      }
      
      // Clear all cached tokens to avoid stale token issues
      return clearAllCachedAuthTokens()
        .then(() => {
          console.log('Attempting to get auth token interactively...');
          return getAuthTokenInteractive();
        })
        .then(token => {
          console.log('Auth token obtained successfully:', token ? '(token present)' : '(no token)');
          sendResponse({ success: !!token });
        })
        .catch(error => {
          console.error('Auth error during login:', error);
          sendResponse({ 
            success: false, 
            error: error instanceof Error ? error.message : String(error) 
          });
        });
    })
    .catch(error => {
      console.error('Error checking Chrome sign-in:', error);
      sendResponse({ 
        success: false, 
        error: 'Error checking Chrome sign-in. Please ensure you are signed into Chrome.'
      });
    });
}

// Function to handle logout requests
function handleLogout(sendResponse: (response: BasicResponse) => void): void {
  removeCachedAuthToken()
    .then(() => {
      sendResponse({ success: true });
    })
    .catch(error => {
      console.error('Logout error:', error);
      sendResponse({ 
        success: false, 
        error: error instanceof Error ? error.message : String(error) 
      });
    });
}

// Function to fetch playlist items
function handleFetchPlaylistItems(playlistId: string, sendResponse: (response: PlaylistItemsResponse) => void): void {
  fetchPlaylistItems(playlistId)
    .then(items => {
      sendResponse({ success: true, items });
    })
    .catch(error => {
      console.error('Error fetching playlist items:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error)
      });
    });
}

// Function to update playlist items
function handleUpdatePlaylistItems(
  playlistId: string, 
  updates: { videoId: string; action: 'add' | 'remove' }[], 
  sendResponse: (response: PlaylistUpdateResponse) => void
): void {
  Promise.all(updates.map(update => {
    if (update.action === 'add') {
      return addVideoToPlaylist(update.videoId, playlistId)
        .then(result => result as PlaylistOperationResult);
    } else {
      // Implement removeVideoFromPlaylist if needed
      return Promise.resolve({ 
        success: false, 
        error: 'Remove action not implemented',
        videoId: update.videoId,
        playlistId
      } as PlaylistOperationResult);
    }
  }))
    .then(results => {
      sendResponse({ success: true, results });
    })
    .catch(error => {
      console.error('Error updating playlist items:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error)
      });
    });
}

// Function to fetch playlist items from YouTube
async function fetchPlaylistItems(playlistId: string): Promise<YouTubePlaylistItem[]> {
  try {
    const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${playlistId}`;
    const data = await fetchWithAuth<{ items: YouTubePlaylistItem[] }>(url);
    return data.items || [];
  } catch (error) {
    console.error('Error fetching playlist items:', error);
    throw error;
  }
}

// Function to handle getting user playlists
function handleGetUserPlaylists(sendResponse: (response: { success: boolean; playlists?: Playlist[]; error?: string }) => void): void {
  getUserPlaylists()
    .then(playlists => {
      sendResponse({ success: true, playlists });
    })
    .catch(error => {
      console.error('Error getting user playlists:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error)
      });
    });
}

// Function to handle video data fetching
function handleFetchVideoData(videoId: string, sendResponse: (response: { success: boolean; videoData?: VideoData; error?: string }) => void): void {
  fetchVideoDetails(videoId)
    .then(videoData => {
      sendResponse({ success: true, videoData });
    })
    .catch(error => {
      console.error('Error fetching video data:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error)
      });
    });
}

// Function to handle video classification
function handleClassifyVideo(videoData: VideoData, sendResponse: (response: { success: boolean; suggestions?: PlaylistSuggestion; rawResponse?: string; error?: string }) => void): void {
  console.log(`Classifying video in ${DEV_MODE ? 'DEV MODE' : 'PRODUCTION MODE'}:`, videoData.title);
  
  classifyVideo(videoData)
    .then(result => {
      sendResponse({ success: true, suggestions: result.suggestions, rawResponse: result.rawResponse });
    })
    .catch(error => {
      console.error('Error classifying video:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error)
      });
    });
}

// Function to handle creating a playlist
function handleCreatePlaylist(playlistName: string, videoData: VideoData, sendResponse: (response: { success: boolean; result?: PlaylistCreationResult; error?: string }) => void): void {
  createPlaylist(playlistName)
    .then(result => {
      // If successful, also add the video to the new playlist
      if (result && result.id) {
        return addVideoToPlaylist(videoData.videoId, result.id)
          .then(addResult => {
            sendResponse({ success: true, result: { playlist: result, addResult } });
          });
      } else {
        sendResponse({ success: true, result: { playlist: result, addResult: { success: false } } as PlaylistCreationResult });
      }
    })
    .catch(error => {
      console.error('Error creating playlist:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error)
      });
    });
}

// Function to handle adding to playlist
function handleAddToPlaylist(videoData: VideoData, playlistId: string, sendResponse: (response: { success: boolean; result?: PlaylistOperationResult; error?: string }) => void): void {
  addVideoToPlaylist(videoData.videoId, playlistId)
    .then(result => {
      sendResponse({ success: true, result });
    })
    .catch(error => {
      console.error('Error adding to playlist:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error)
      });
    });
}

// Fetch video and channel details from YouTube API using OAuth
async function fetchVideoDetails(videoId: string): Promise<VideoData> {
  try {
    // Step 1: Fetch video details using OAuth authentication
    const videoUrl = `${YOUTUBE_API_BASE_URL}/videos?part=snippet&id=${videoId}`;
    const videoData = await fetchWithAuth<YouTubeVideoListResponse>(videoUrl);

    if (!videoData.items || videoData.items.length === 0) {
      throw new Error('Video not found or API returned no items.');
    }

    const videoSnippet = videoData.items[0].snippet;
    const channelId = videoSnippet.channelId;

    // Step 2: Fetch channel details using OAuth authentication
    const channelUrl = `${YOUTUBE_API_BASE_URL}/channels?part=snippet&id=${channelId}`;
    const channelData = await fetchWithAuth<YouTubeChannelListResponse>(channelUrl);

    let channelDescription = '';
    if (channelData.items && channelData.items.length > 0) {
      channelDescription = channelData.items[0].snippet.description;
    } else {
      console.warn('Channel data returned empty items array');
    }

    // Return the combined video data
    return {
      videoId,
      title: videoSnippet.title,
      channel: videoSnippet.channelTitle,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      description: videoSnippet.description,
      tags: videoSnippet.tags || [],
      channelId,
      channelDescription,
    };
  } catch (error) {
    console.error('Error fetching video details:', error);
    throw error;
  }
}

// Classify video using OpenAI API
async function classifyVideo(
  videoData: VideoData
): Promise<{ suggestions: PlaylistSuggestion; rawResponse: string }> {
  // Use dummy function if in dev mode
  if (DEV_MODE) {
    console.log('Using dummy classification in DEV_MODE');
    return getDummyClassification(videoData);
  }

  // Get API key from storage
  const { openaiApiKey } = await chrome.storage.sync.get(['openaiApiKey']);

  if (!openaiApiKey) {
    throw new Error('OpenAI API key not set. Please set it in the extension options.');
  }

  // Get existing playlists to provide context
  const playlists = await getUserPlaylists();

  // Build the prompt
  const prompt = buildClassificationPrompt(videoData, playlists);

  // Call OpenAI API
  const response = await fetch(OPENAI_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openaiApiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-3.5-turbo',
      messages: [
        {
          role: 'system',
          content:
            'You are a helpful assistant that suggests appropriate YouTube playlists for videos. Your response should be in JSON format with suggested playlists and confidence scores.',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.7,
    }),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`OpenAI API error: ${error.error?.message || 'Unknown error'}`);
  }

  const data = await response.json();

  // Parse response to get suggestions
  try {
    const content = data.choices[0].message.content;
    const suggestions = parseAISuggestions(content);

    return {
      suggestions,
      rawResponse: content,
    };
  } catch (error) {
    console.error('Error parsing AI response:', error);
    throw new Error('Failed to parse AI response');
  }
}

// Dummy function for development testing
async function getDummyClassification(
  videoData: VideoData
): Promise<{ suggestions: PlaylistSuggestion; rawResponse: string }> {
  console.log('Using dummy classification for:', videoData.title);

  // Get existing playlists
  const playlists = await getUserPlaylists();
  const playlistNames = playlists.map((p) => p.title);

  // Randomly select a category from default categories
  const categories = ['Learning', 'Entertainment', 'Music', 'Fitness', 'Technology'];
  const randomCategory = categories[Math.floor(Math.random() * categories.length)];

  // Determine if we should use an existing playlist or suggest a new one
  const useExisting = Math.random() > 0.3 && playlistNames.includes(randomCategory);

  const dummySuggestion: PlaylistSuggestion = {
    existingPlaylist: useExisting ? randomCategory : null,
    newPlaylists: useExisting ? [] : [randomCategory],
    confidence: 0.7 + Math.random() * 0.3, // Random confidence between 0.7 and 1.0
  };

  // Create a mock raw response that mimics OpenAI's JSON format
  const rawResponse = JSON.stringify(dummySuggestion, null, 2);

  return {
    suggestions: dummySuggestion,
    rawResponse,
  };
}

// Build prompt for OpenAI classification
function buildClassificationPrompt(videoData: VideoData, existingPlaylists: Playlist[]): string {
  const playlistNames = existingPlaylists.map((p: Playlist) => p.title).join(', ');

  // Build a comprehensive prompt with all available metadata
  let prompt = `
Analyze this YouTube video and suggest the most appropriate playlist category.

Video Title: ${videoData.title}
Channel: ${videoData.channel}
`;

  // Add additional metadata if available
  if (videoData.description) {
    prompt += `\nDescription: ${videoData.description.substring(0, 500)}${videoData.description.length > 500 ? '...' : ''}`;
  }

  if (videoData.tags && videoData.tags.length > 0) {
    prompt += `\nTags: ${videoData.tags.join(', ')}`;
  }

  if (videoData.channelDescription) {
    prompt += `\nChannel Description: ${videoData.channelDescription.substring(0, 250)}${videoData.channelDescription.length > 250 ? '...' : ''}`;
  }

  prompt += `\n\n${
    existingPlaylists.length > 0
      ? `Existing Playlists: ${playlistNames}

If this video fits well into any of the existing playlists listed above, suggest that playlist.
If not, suggest up to 2 new playlist names that would be appropriate for this video.
`
      : `Suggest up to 3 playlist names that would be appropriate for this video.`
  }

For example, categories might include "Learning", "Entertainment", "Music", "Fitness", "Technology", etc.
Make your suggestions specific to the video content.

Return your response in JSON format like this:
{
  "existingPlaylist": "Playlist name if it fits an existing one, or null if none fit well",
  "newPlaylists": ["Suggested new playlist 1", "Suggested new playlist 2"],
  "confidence": 0.8
}
`;

  return prompt;
}

// Parse AI suggestions
function parseAISuggestions(aiResponse: string): PlaylistSuggestion {
  try {
    // Extract JSON from the response
    const jsonMatch = aiResponse.match(/```json\n([\s\S]*)\n```/) || aiResponse.match(/{[\s\S]*}/);

    const jsonString = jsonMatch ? jsonMatch[1] || jsonMatch[0] : aiResponse;

    const result = JSON.parse(jsonString);

    // Format the result
    return {
      existingPlaylist: result.existingPlaylist,
      newPlaylists: result.newPlaylists || [],
      confidence: result.confidence || 0.5,
    };
  } catch (error) {
    console.error('Failed to parse AI response:', error, aiResponse);

    // Fallback parsing - try to extract suggestions from text
    const existingPlaylistMatch = aiResponse.match(/existing playlist[:\s]+["']?([^"'\n.]+)["']?/i);
    const newPlaylistsMatch = aiResponse.match(/new playlist[s]?[:\s]+["']?([^"'\n.]+)["']?/i);

    return {
      existingPlaylist: existingPlaylistMatch ? existingPlaylistMatch[1].trim() : null,
      newPlaylists: newPlaylistsMatch ? [newPlaylistsMatch[1].trim()] : [],
      confidence: 0.5,
    };
  }
}

// Create a new playlist and add video using OAuth
async function createPlaylist(title: string, description: string = ''): Promise<YouTubePlaylist> {
  try {
    const createUrl = `${YOUTUBE_API_BASE_URL}/playlists?part=snippet,status`;
    
    const createBody = {
      snippet: {
        title: title,
        description: description
      },
      status: {
        privacyStatus: 'private'
      }
    };
    
    const newPlaylist = await fetchWithAuth<YouTubePlaylist>(createUrl, {
      method: 'POST',
      body: createBody
    });
    
    console.log('Created new playlist:', newPlaylist);
    return newPlaylist;
  } catch (error) {
    console.error('Error creating playlist:', error);
    throw error;
  }
}
