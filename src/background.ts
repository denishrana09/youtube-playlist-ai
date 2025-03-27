// Background script for YouTube Smart Playlist Organizer

// Constants for API endpoints
const YOUTUBE_API_BASE_URL = 'https://www.googleapis.com/youtube/v3';
const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';
const DEV_MODE = true; // Development flag to avoid OpenAI API calls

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

interface Playlist {
  id: string;
  title: string;
  itemCount: number;
  description: string;
}

interface PlaylistSuggestion {
  existingPlaylist: string | null;
  newPlaylists: string[];
  confidence: number;
}

// YouTube API response interfaces
interface YouTubeSnippet {
  title: string;
  description: string;
  tags?: string[];
  channelId: string;
  channelTitle: string;
}

interface YouTubeVideoItem {
  id: string;
  snippet: YouTubeSnippet;
}

interface YouTubeVideoListResponse {
  items?: YouTubeVideoItem[];
  error?: {
    message?: string;
    code?: number;
    errors?: unknown[];
  };
}

interface YouTubeChannelSnippet {
  title: string;
  description: string;
  customUrl?: string;
  publishedAt?: string;
  thumbnails?: Record<string, unknown>;
}

interface YouTubeChannelItem {
  id: string;
  snippet: YouTubeChannelSnippet;
}

interface YouTubeChannelListResponse {
  items?: YouTubeChannelItem[];
  error?: {
    message?: string;
    code?: number;
    errors?: unknown[];
  };
}

// Initialize extension
chrome.runtime.onInstalled.addListener(() => {
  console.log('YouTube Smart Playlist Organizer installed');

  // Set default settings if not already set
  chrome.storage.sync.get(['openaiApiKey', 'youtubeApiKey', 'defaultPlaylists'], (result) => {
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

// Handle messages from content script
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  console.log('Received message:', message);

  if (message.action === 'fetchVideoData') {
    fetchVideoDetails(message.videoId)
      .then((videoData) => {
        sendResponse({ success: true, videoData });
      })
      .catch((error) => {
        console.error('Error fetching video data:', error);
        sendResponse({ success: false, error: error.message });
      });

    return true; // Indicate async response
  }

  if (message.action === 'classifyVideo') {
    classifyVideo(message.videoData)
      .then((result) => {
        sendResponse({ success: true, ...result });
      })
      .catch((error) => {
        console.error('Classification error:', error);
        sendResponse({ success: false, error: error.message });
      });

    return true; // Indicate async response
  }

  if (message.action === 'getUserPlaylists') {
    getUserPlaylists()
      .then((playlists) => {
        sendResponse({ success: true, playlists });
      })
      .catch((error) => {
        console.error('Error getting playlists:', error);
        sendResponse({ success: false, error: error.message });
      });

    return true; // Indicate async response
  }

  if (message.action === 'addToPlaylist') {
    addVideoToPlaylist(message.videoData.videoId, message.playlistId)
      .then((result) => {
        sendResponse({ success: true, result });
      })
      .catch((error) => {
        console.error('Error adding to playlist:', error);
        sendResponse({ success: false, error: error.message });
      });

    return true; // Indicate async response
  }

  if (message.action === 'createPlaylist') {
    createPlaylist(message.playlistName, message.videoData.videoId)
      .then((result) => {
        sendResponse({ success: true, result });
      })
      .catch((error) => {
        console.error('Error creating playlist:', error);
        sendResponse({ success: false, error: error.message });
      });

    return true; // Indicate async response
  }
});

// Fetch video and channel details from YouTube API
async function fetchVideoDetails(videoId: string): Promise<VideoData> {
  const { youtubeApiKey } = await chrome.storage.sync.get(['youtubeApiKey']);

  if (!youtubeApiKey) {
    throw new Error('YouTube API key not set. Please set it in the extension options.');
  }

  try {
    // Step 1: Fetch video details
    const videoUrl = `${YOUTUBE_API_BASE_URL}/videos?part=snippet&id=${videoId}&key=${youtubeApiKey}`;
    const videoResponse = await fetch(videoUrl);

    if (!videoResponse.ok) {
      const errorData = (await videoResponse.json()) as YouTubeVideoListResponse;
      throw new Error(
        `YouTube API error (Videos): ${videoResponse.status} ${errorData?.error?.message || 'Unknown error'}`
      );
    }

    const videoData = (await videoResponse.json()) as YouTubeVideoListResponse;

    if (!videoData.items || videoData.items.length === 0) {
      throw new Error('Video not found or API returned no items.');
    }

    const videoSnippet = videoData.items[0].snippet;
    const channelId = videoSnippet.channelId;

    // Step 2: Fetch channel details
    const channelUrl = `${YOUTUBE_API_BASE_URL}/channels?part=snippet&id=${channelId}&key=${youtubeApiKey}`;
    const channelResponse = await fetch(channelUrl);

    let channelDescription = '';

    if (channelResponse.ok) {
      const channelData = (await channelResponse.json()) as YouTubeChannelListResponse;
      if (channelData.items && channelData.items.length > 0) {
        channelDescription = channelData.items[0].snippet.description;
      } else {
        console.warn('Channel data returned empty items array');
      }
    } else {
      console.warn('Failed to fetch channel details, continuing with basic video data');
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

// Get user's YouTube playlists
// For MVP, we'll use mock data
async function getUserPlaylists(): Promise<Playlist[]> {
  // TODO: Implement actual YouTube API call
  // For now, return mock data

  const { defaultPlaylists } = await chrome.storage.sync.get(['defaultPlaylists']);

  return defaultPlaylists.map((title: string, index: number) => ({
    id: `mock-playlist-${index}`,
    title,
    itemCount: 0,
    description: `${title} videos`,
  }));
}

// Add video to playlist
// For MVP, we'll just log the action
async function addVideoToPlaylist(
  videoId: string,
  playlistId: string
): Promise<{ status: string; message: string }> {
  // TODO: Implement actual YouTube API call
  console.log(`Adding video ${videoId} to playlist ${playlistId}`);

  // Mock successful response
  return {
    status: 'success',
    message: 'Video added to playlist successfully',
  };
}

// Create a new playlist and add video
// For MVP, we'll just log the action and add to defaultPlaylists
async function createPlaylist(
  name: string,
  videoId: string
): Promise<{
  status: string;
  message: string;
  playlistId: string;
  playlistName: string;
}> {
  // TODO: Implement actual YouTube API call
  console.log(`Creating playlist "${name}" and adding video ${videoId}`);

  // Get current playlists
  const { defaultPlaylists } = await chrome.storage.sync.get(['defaultPlaylists']);

  // Check if playlist already exists
  if (defaultPlaylists.includes(name)) {
    // If exists, just add to this playlist
    const existingIndex = defaultPlaylists.indexOf(name);
    return addVideoToPlaylist(videoId, `mock-playlist-${existingIndex}`).then(() => ({
      status: 'success',
      message: 'Video added to existing playlist',
      playlistId: `mock-playlist-${existingIndex}`,
      playlistName: name,
    }));
  }

  // Add new playlist to defaults
  const updatedPlaylists = [...defaultPlaylists, name];
  await chrome.storage.sync.set({ defaultPlaylists: updatedPlaylists });

  // Mock successful response
  return {
    status: 'success',
    message: 'Playlist created and video added successfully',
    playlistId: `mock-playlist-${updatedPlaylists.length - 1}`,
    playlistName: name,
  };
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

  const dummyResponse = {
    existingPlaylist: useExisting ? randomCategory : null,
    newPlaylists: useExisting ? [] : [randomCategory],
    confidence: 0.7 + Math.random() * 0.3, // Random confidence between 0.7 and 1.0
  };

  // Create a mock raw response that mimics OpenAI's JSON format
  const rawResponse = JSON.stringify(dummyResponse, null, 2);

  return {
    suggestions: dummyResponse,
    rawResponse,
  };
}

// For debugging
console.log('Background script loaded');
