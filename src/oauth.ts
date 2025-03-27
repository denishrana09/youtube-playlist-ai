// Custom OAuth flow for YouTube API with channel selection support

// Types for OAuth flow
export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope: string;
}

export interface ChannelInfo {
  id: string;
  title: string;
  thumbnailUrl?: string;
}

export interface StoredCredential {
  token: string;
  refreshToken: string;
  expiry: number;
  channelId: string;
  channelTitle: string;
}

// Interface for auth status response
export interface AuthStatusResponse {
  isAuthenticated: boolean;
  currentChannel?: ChannelInfo;
  availableChannels?: ChannelInfo[];
  message: string;
  error?: string;
  success: boolean;
}

// Interface for generic success/error response
export interface BasicResponse {
  success: boolean;
  error?: string;
  message?: string;
  channels?: ChannelInfo[];
}

// YouTube API response interfaces
interface YouTubeChannelSnippet {
  title: string;
  description: string;
  thumbnails?: {
    default?: { url: string; width: number; height: number };
    medium?: { url: string; width: number; height: number };
    high?: { url: string; width: number; height: number };
  };
}

interface YouTubeChannel {
  id: string;
  snippet: YouTubeChannelSnippet;
}

interface YouTubeChannelListResponse {
  items: YouTubeChannel[];
}

// Storage type for chrome.storage.local.get(null) response
interface LocalStorageData {
  [key: string]: unknown;
}

// Get the Google OAuth Client ID from manifest
function getClientId(): string {
  // TypeScript doesn't know about the oauth2 property in manifest
  const manifest = chrome.runtime.getManifest() as unknown as { oauth2?: { client_id?: string; client_secret?: string } };
  return manifest.oauth2?.client_id || '';
}

// Get the Google OAuth Client Secret from manifest
function getClientSecret(): string {
  // TypeScript doesn't know about the oauth2 property in manifest
  const manifest = chrome.runtime.getManifest() as unknown as { oauth2?: { client_id?: string; client_secret?: string } };
  return manifest.oauth2?.client_secret || '';
}

// OAuth Configuration
const CLIENT_ID = getClientId();
const CLIENT_SECRET = getClientSecret();
const REDIRECT_URL = chrome.identity.getRedirectURL("oauth2");
const SCOPES = ["https://www.googleapis.com/auth/youtube.force-ssl"]; 

// Start the OAuth flow - opens a tab with Google auth
export function initiateAuth(): Promise<string> {
  const authUrl = new URL("https://accounts.google.com/o/oauth2/auth");
  authUrl.searchParams.append("client_id", CLIENT_ID);
  authUrl.searchParams.append("redirect_uri", REDIRECT_URL);
  authUrl.searchParams.append("response_type", "code");
  authUrl.searchParams.append("scope", SCOPES.join(" "));
  authUrl.searchParams.append("access_type", "offline");
  authUrl.searchParams.append("prompt", "consent select_account");
  
  console.log('Starting web auth flow with URL:', authUrl.toString());
  
  return new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow(
      { url: authUrl.toString(), interactive: true },
      (redirectUrl) => {
        if (chrome.runtime.lastError) {
          console.error('Web auth flow error:', chrome.runtime.lastError);
          reject(chrome.runtime.lastError);
          return;
        }
        
        if (!redirectUrl) {
          console.error('No redirect URL returned');
          reject(new Error("No redirect URL returned"));
          return;
        }
        
        // Extract the authorization code from redirect URL
        console.log('Got redirect URL:', redirectUrl);
        const url = new URL(redirectUrl);
        const code = url.searchParams.get("code");
        
        if (!code) {
          console.error('No authorization code found in:', redirectUrl);
          reject(new Error("No authorization code found"));
          return;
        }
        
        console.log('Authorization code obtained');
        resolve(code);
      }
    );
  });
}

// Exchange auth code for tokens
export async function getTokenFromCode(code: string): Promise<TokenResponse> {
  console.log('Exchanging authorization code for tokens');
  console.log('REDIRECT_URL', REDIRECT_URL);
  const tokenUrl = "https://oauth2.googleapis.com/token";
  const params = new URLSearchParams();
  params.append("client_id", CLIENT_ID);
  params.append("client_secret", CLIENT_SECRET);
  params.append("redirect_uri", REDIRECT_URL);
  params.append("code", code);
  params.append("grant_type", "authorization_code");
  
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: params
  });
  
  if (!response.ok) {
    const errorData = await response.text();
    console.error('Token exchange failed:', response.status, errorData);
    throw new Error(`Token exchange failed: ${response.status}`);
  }
  
  const tokenData = await response.json();
  console.log('Tokens obtained successfully');
  return tokenData;
}

// Get list of channels the user has access to
export async function fetchUserChannels(accessToken: string): Promise<ChannelInfo[]> {
  console.log('Fetching user channels with token');
  
  const response = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
    {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    }
  );
  
  if (!response.ok) {
    const errorData = await response.text();
    console.error('Failed to fetch channels:', response.status, errorData);
    throw new Error(`Failed to fetch channels: ${response.status}`);
  }
  
  const data = await response.json() as YouTubeChannelListResponse;
  console.log('User channels retrieved:', data.items.length);
  
  return data.items.map((item: YouTubeChannel) => ({
    id: item.id,
    title: item.snippet.title,
    thumbnailUrl: item.snippet.thumbnails?.default?.url
  }));
}

// Store tokens for a specific channel
export async function storeChannelCredentials(
  channelId: string, 
  channelTitle: string, 
  token: string,
  refreshToken: string,
  expiresIn: number
): Promise<void> {
  console.log('Storing credentials for channel:', channelTitle);
  
  const expiry = Date.now() + (expiresIn * 1000);
  
  const credential: StoredCredential = {
    token,
    refreshToken,
    expiry,
    channelId,
    channelTitle
  };
  
  // Store in chrome.storage
  await chrome.storage.local.set({
    [`channel_${channelId}`]: credential,
    currentChannelId: channelId
  });
  
  // Clean up temporary token data after successful storage
  await chrome.storage.local.remove('tokenData');
  
  console.log('Credentials stored successfully for channel ID:', channelId);
}

// Get stored credentials for current or specific channel
export async function getStoredCredentials(channelId?: string): Promise<StoredCredential | null> {
  // If no channelId provided, get the current one
  if (!channelId) {
    const data: LocalStorageData = await new Promise((resolve) => {
      chrome.storage.local.get("currentChannelId", (result) => {
        resolve(result as unknown as LocalStorageData);
      });
    });
    
    if (!data.currentChannelId) {
      console.log('No current channel ID found');
      return null;
    }
    channelId = data.currentChannelId as string;
  }
  
  console.log('Getting stored credentials for channel ID:', channelId);
  
  const result: LocalStorageData = await new Promise((resolve) => {
    chrome.storage.local.get(`channel_${channelId}`, (data) => {
      resolve(data as unknown as LocalStorageData);
    });
  });
  
  return result[`channel_${channelId}`] as StoredCredential || null;
}

// Get fresh token (refreshing if needed)
export async function getFreshToken(channelId?: string): Promise<string | null> {
  const credentials = await getStoredCredentials(channelId);
  
  if (!credentials) {
    console.log('No credentials found for channel');
    return null;
  }
  
  // Check if token is still valid
  if (Date.now() < credentials.expiry) {
    console.log('Using existing token for channel:', credentials.channelTitle);
    return credentials.token;
  }
  
  console.log('Token expired, refreshing for channel:', credentials.channelTitle);
  
  // Token expired, refresh it
  try {
    const tokenUrl = "https://oauth2.googleapis.com/token";
    const params = new URLSearchParams();
    params.append("client_id", CLIENT_ID);
    params.append("client_secret", CLIENT_SECRET);
    params.append("refresh_token", credentials.refreshToken);
    params.append("grant_type", "refresh_token");
    
    const response = await fetch(tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: params
    });
    
    if (!response.ok) {
      const errorData = await response.text();
      console.error('Token refresh failed:', response.status, errorData);
      throw new Error(`Token refresh failed: ${response.status}`);
    }
    
    const data = await response.json();
    console.log('Token refreshed successfully');
    
    // Update stored token
    await storeChannelCredentials(
      credentials.channelId,
      credentials.channelTitle,
      data.access_token,
      credentials.refreshToken, // Keep existing refresh token
      data.expires_in
    );
    
    return data.access_token;
  } catch (error) {
    console.error("Error refreshing token:", error);
    return null;
  }
}

// Get current channel info
export async function getCurrentChannel(): Promise<ChannelInfo | null> {
  const data: LocalStorageData = await new Promise((resolve) => {
    chrome.storage.local.get(["currentChannelId"], (result) => {
      resolve(result as unknown as LocalStorageData);
    });
  });
  
  if (!data.currentChannelId) {
    return null;
  }
  
  const credentials = await getStoredCredentials(data.currentChannelId as string);
  if (!credentials) {
    return null;
  }
  
  return {
    id: credentials.channelId,
    title: credentials.channelTitle
  };
}

// Get all stored channels
export async function getAllStoredChannels(): Promise<ChannelInfo[]> {
  // Use a promise to properly handle chrome.storage.local.get
  const data: LocalStorageData = await new Promise((resolve) => {
    chrome.storage.local.get(null, (result) => {
      resolve(result as unknown as LocalStorageData);
    });
  });
  
  const channels: ChannelInfo[] = [];
  
  for (const key in data) {
    if (key.startsWith('channel_')) {
      const credential = data[key] as StoredCredential;
      channels.push({
        id: credential.channelId,
        title: credential.channelTitle
      });
    }
  }
  
  return channels;
}

// Complete auth flow with channel discovery
export async function completeAuthFlow(): Promise<{success: boolean, channels?: ChannelInfo[]}> {
  try {
    console.log('Starting complete auth flow');
    
    // Step 1: Get authorization code
    const code = await initiateAuth();
    
    // Step 2: Exchange code for tokens
    const tokenData = await getTokenFromCode(code);
    
    // Step 3: Get channels available to the user
    const channels = await fetchUserChannels(tokenData.access_token);
    
    // Store available channels and token data for later selection
    await chrome.storage.local.set({ 
      availableChannels: channels,
      tokenData: tokenData
    });
    
    console.log('Auth flow completed successfully with', channels.length, 'channels');
    
    return {
      success: true,
      channels: channels
    };
  } catch (error) {
    console.error("Auth flow error:", error);
    return {
      success: false
    };
  }
}

// Select and store a specific channel
export async function selectChannel(channelId: string): Promise<boolean> {
  try {
    console.log('Selecting channel:', channelId);
    
    // Get available channels
    const data: LocalStorageData = await new Promise((resolve) => {
      chrome.storage.local.get(["availableChannels", "tokenData"], (result) => {
        resolve(result as unknown as LocalStorageData);
      });
    });
    
    const channels = data.availableChannels as ChannelInfo[] || [];
    const tokenData = data.tokenData as TokenResponse;
    
    if (!channels || channels.length === 0) {
      console.error('No available channels found');
      throw new Error("No available channels found. Please login again.");
    }
    
    // Find the selected channel
    const selectedChannel = channels.find(c => c.id === channelId);
    if (!selectedChannel) {
      console.error('Selected channel not found in available channels');
      throw new Error("Selected channel not found");
    }
    
    // We don't need to do a second OAuth flow, use the tokens we already have
    if (!tokenData) {
      console.error('No token data available, need to authenticate first');
      throw new Error("No authentication tokens available. Please login again.");
    }
    
    // Store the credentials for this channel using existing tokens
    await storeChannelCredentials(
      channelId,
      selectedChannel.title,
      tokenData.access_token,
      tokenData.refresh_token,
      tokenData.expires_in
    );
    
    console.log('Channel selected successfully:', selectedChannel.title);
    return true;
  } catch (error) {
    console.error("Channel selection error:", error);
    return false;
  }
}

// Check auth status incorporating channel information
export async function checkAuthStatus(): Promise<AuthStatusResponse> {
  try {
    const currentChannel = await getCurrentChannel();
    
    if (!currentChannel) {
      console.log('No current channel found');
      return { 
        isAuthenticated: false,
        success: true, 
        message: 'Not authenticated with any YouTube channel'
      };
    }
    
    // Try to get a token
    const token = await getFreshToken(currentChannel.id);
    const isAuthenticated = !!token;
    
    // Get all available channels the user has authenticated with
    const availableChannels = await getAllStoredChannels();
    
    console.log('Auth status:', isAuthenticated ? 'Authenticated' : 'Not authenticated', 
      'with channel:', currentChannel.title);
    
    return { 
      isAuthenticated,
      currentChannel,
      availableChannels,
      success: true,
      message: isAuthenticated 
        ? `Authenticated with YouTube channel: ${currentChannel.title}` 
        : 'Not authenticated with YouTube'
    };
  } catch (error) {
    console.error('Error checking auth status:', error);
    return { 
      isAuthenticated: false,
      success: false,
      error: error instanceof Error ? error.message : String(error),
      message: 'Error checking authentication status'
    };
  }
}

// Logout from current channel
export async function logout(): Promise<boolean> {
  try {
    const currentChannel = await getCurrentChannel();
    
    if (currentChannel) {
      // Remove the current channel's credentials
      await chrome.storage.local.remove([
        `channel_${currentChannel.id}`,
        'currentChannelId'
      ]);
      
      console.log('Logged out from channel:', currentChannel.title);
    } else {
      console.log('No current channel to logout from');
    }
    
    return true;
  } catch (error) {
    console.error('Error during logout:', error);
    return false;
  }
} 