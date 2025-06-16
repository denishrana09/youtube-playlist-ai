// Background script for YouTube Smart Playlist Organizer
import {
  getFreshToken,
  completeAuthFlow,
  selectChannel,
  checkAuthStatus as oauthCheckAuthStatus,
  logout as oauthLogout,
  BasicResponse,
  AuthStatusResponse,
} from './oauth';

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

// Function to make an authenticated API call to YouTube
async function fetchWithAuth<T>(
  url: string,
  options: { method?: string; body?: Record<string, unknown> } = {}
): Promise<T> {
  try {
    const token = await getFreshToken();
    if (!token) {
      throw new Error('Authentication required');
    }

    // Set up headers with OAuth token
    const headers = new Headers({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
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

    return (await response.json()) as T;
  } catch (error) {
    console.error('Error fetching with auth:', error);
    throw error;
  }
}

// Initialize extension
chrome.runtime.onInstalled.addListener(() => {
  console.log('YouTube Smart Playlist Organizer installed');
  console.log(
    'DEV_MODE:',
    DEV_MODE ? 'enabled (using dummy classification)' : 'disabled (using OpenAI)'
  );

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

    case 'selectChannel':
      handleSelectChannel(message.channelId, sendResponse);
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
    return response.items.map((item) => ({
      id: item.id,
      title: item.snippet.title,
    }));
  } catch (error) {
    console.error('Error fetching playlists:', error);
    throw error;
  }
}

// Function to add a video to a playlist
async function addVideoToPlaylist(
  videoId: string,
  playlistId: string
): Promise<PlaylistOperationResult> {
  try {
    const url = 'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet';
    const body = {
      snippet: {
        playlistId: playlistId,
        resourceId: {
          kind: 'youtube#video',
          videoId: videoId,
        },
      },
    };

    await fetchWithAuth(url, { method: 'POST', body });

    return {
      success: true,
      playlistId,
      videoId,
    };
  } catch (error) {
    console.error('Error adding video to playlist:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
      playlistId,
      videoId,
    };
  }
}

// For debugging
console.log('Background script loaded with OAuth support');

// Export the getPlaylistItems function to avoid the linter error
export async function getPlaylistItems(playlistId: string): Promise<YouTubePlaylistItem[]> {
  try {
    const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${playlistId}&maxResults=50`;

    const response = await fetchWithAuth<{ items: YouTubePlaylistItem[] }>(url);

    return response.items || [];
  } catch (error) {
    console.error('Error fetching playlist items:', error);
    return [];
  }
}

// Function to handle getting authentication status
function handleGetAuthStatus(sendResponse: (response: AuthStatusResponse) => void): void {
  oauthCheckAuthStatus().then(sendResponse);
}

// Function to handle login requests
function handleLogin(sendResponse: (response: BasicResponse) => void): void {
  console.log('Login request received');

  completeAuthFlow()
    .then((result) => {
      if (result.success && result.channels && result.channels.length > 0) {
        // If there's only one channel, select it automatically
        if (result.channels.length === 1) {
          selectChannel(result.channels[0].id)
            .then((success) => {
              sendResponse({
                success,
                message: success ? 'Authentication successful' : 'Failed to select channel',
              });
            })
            .catch((error) => {
              sendResponse({
                success: false,
                error: error instanceof Error ? error.message : String(error),
              });
            });
        } else {
          // For multiple channels, return success with channels list
          sendResponse({
            success: true,
            channels: result.channels,
            message: 'Please select a channel to continue',
          });
        }
      } else {
        sendResponse({
          success: false,
          error: 'Could not retrieve YouTube channels',
        });
      }
    })
    .catch((error) => {
      console.error('Auth error during login:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    });
}

// Function to handle logout requests
function handleLogout(sendResponse: (response: BasicResponse) => void): void {
  oauthLogout()
    .then((success) => {
      sendResponse({
        success,
        message: success ? 'Logout successful' : 'Logout failed',
      });
    })
    .catch((error) => {
      console.error('Logout error:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    });
}

// Function to handle channel selection
function handleSelectChannel(
  channelId: string,
  sendResponse: (response: BasicResponse) => void
): void {
  selectChannel(channelId)
    .then((success) => {
      sendResponse({
        success,
        message: success ? 'Channel selected successfully' : 'Failed to select channel',
      });
    })
    .catch((error) => {
      console.error('Channel selection error:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    });
}

// Function to fetch playlist items
function handleFetchPlaylistItems(
  playlistId: string,
  sendResponse: (response: PlaylistItemsResponse) => void
): void {
  fetchPlaylistItems(playlistId)
    .then((items) => {
      sendResponse({ success: true, items });
    })
    .catch((error) => {
      console.error('Error fetching playlist items:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    });
}

// Function to update playlist items
function handleUpdatePlaylistItems(
  playlistId: string,
  updates: { videoId: string; action: 'add' | 'remove' }[],
  sendResponse: (response: PlaylistUpdateResponse) => void
): void {
  Promise.all(
    updates.map((update) => {
      if (update.action === 'add') {
        return addVideoToPlaylist(update.videoId, playlistId).then(
          (result) => result as PlaylistOperationResult
        );
      } else {
        // Implement removeVideoFromPlaylist if needed
        return Promise.resolve({
          success: false,
          error: 'Remove action not implemented',
          videoId: update.videoId,
          playlistId,
        } as PlaylistOperationResult);
      }
    })
  )
    .then((results) => {
      sendResponse({ success: true, results });
    })
    .catch((error) => {
      console.error('Error updating playlist items:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error),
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
function handleGetUserPlaylists(
  sendResponse: (response: { success: boolean; playlists?: Playlist[]; error?: string }) => void
): void {
  getUserPlaylists()
    .then((playlists) => {
      sendResponse({ success: true, playlists });
    })
    .catch((error) => {
      console.error('Error getting user playlists:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    });
}

// Function to handle video data fetching
function handleFetchVideoData(
  videoId: string,
  sendResponse: (response: { success: boolean; videoData?: VideoData; error?: string }) => void
): void {
  fetchVideoDetails(videoId)
    .then((videoData) => {
      sendResponse({ success: true, videoData });
    })
    .catch((error) => {
      console.error('Error fetching video data:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    });
}

// Function to handle video classification
function handleClassifyVideo(
  videoData: VideoData,
  sendResponse: (response: {
    success: boolean;
    suggestions?: PlaylistSuggestion;
    rawResponse?: string;
    error?: string;
  }) => void
): void {
  console.log(
    `Classifying video in ${DEV_MODE ? 'DEV MODE' : 'PRODUCTION MODE'}:`,
    videoData.title
  );

  classifyVideo(videoData)
    .then((result) => {
      sendResponse({
        success: true,
        suggestions: result.suggestions,
        rawResponse: result.rawResponse,
      });
    })
    .catch((error) => {
      console.error('Error classifying video:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    });
}

// Function to handle creating a playlist
function handleCreatePlaylist(
  playlistName: string,
  videoData: VideoData,
  sendResponse: (response: {
    success: boolean;
    result?: PlaylistCreationResult;
    error?: string;
  }) => void
): void {
  createPlaylist(playlistName)
    .then((result) => {
      // If successful, also add the video to the new playlist
      if (result && result.id) {
        return addVideoToPlaylist(videoData.videoId, result.id).then((addResult) => {
          sendResponse({ success: true, result: { playlist: result, addResult } });
        });
      } else {
        sendResponse({
          success: true,
          result: { playlist: result, addResult: { success: false } } as PlaylistCreationResult,
        });
      }
    })
    .catch((error) => {
      console.error('Error creating playlist:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    });
}

// Function to handle adding to playlist
function handleAddToPlaylist(
  videoData: VideoData,
  playlistId: string,
  sendResponse: (response: {
    success: boolean;
    result?: PlaylistOperationResult;
    error?: string;
  }) => void
): void {
  addVideoToPlaylist(videoData.videoId, playlistId)
    .then((result) => {
      sendResponse({ success: true, result });
    })
    .catch((error) => {
      console.error('Error adding to playlist:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : String(error),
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
    newPlaylists: [randomCategory],
    // newPlaylists: useExisting ? [] : [randomCategory],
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
        description: description,
      },
      status: {
        privacyStatus: 'private',
      },
    };

    const newPlaylist = await fetchWithAuth<YouTubePlaylist>(createUrl, {
      method: 'POST',
      body: createBody,
    });

    console.log('Created new playlist:', newPlaylist);
    return newPlaylist;
  } catch (error) {
    console.error('Error creating playlist:', error);
    throw error;
  }
}
