# YouTube Smart Playlist Organizer - OAuth Setup Guide

This guide will walk you through the process of setting up OAuth authentication for the YouTube Smart Playlist Organizer extension. OAuth allows the extension to access YouTube API on your behalf without requiring you to share your YouTube credentials.

## Why OAuth is Better Than API Keys

- **Better Quota Management**: OAuth requests have higher quota limits than API key requests
- **Full Playlist Access**: OAuth allows the extension to manage your playlists directly
- **No API Key Needed**: You don't need to create or manage a YouTube API key
- **More Secure**: OAuth uses secure token-based authentication with proper expiration

## Prerequisites

Before you begin, you need:
- A Google account
- Chrome browser with the extension installed

## Step 1: Create a Google Cloud Project

1. Go to the [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project (or select an existing one)
3. Name it something recognizable like "YouTube Smart Playlist Organizer"
4. Wait for the project creation to complete

## Step 2: Enable the YouTube API

1. In your Google Cloud project, navigate to "APIs & Services" > "Library"
2. Search for "YouTube Data API v3"
3. Select it and click "Enable"

## Step 3: Create OAuth Credentials

1. Go to "APIs & Services" > "Credentials"
2. Click "Create Credentials" > "OAuth client ID"
3. For Application Type, select "Chrome Extension"
4. Give your OAuth client a name (e.g., "YouTube Smart Playlist Organizer")
5. For Application ID, enter your Chrome extension ID
   - To find your extension ID, go to `chrome://extensions/`, enable "Developer mode" in the top right, and look for the extension ID under the extension name
6. Click "Create"
7. Note your Client ID (it will look like `XXXXXXXXXX-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX.apps.googleusercontent.com`)

## Step 4: Configure the Extension

1. In Chrome, right-click on the YouTube Smart Playlist Organizer icon and select "Options"
2. In the settings page, paste your Client ID into the "OAuth Client ID" field
3. Click "Save Settings"
4. Click "Login to YouTube" to authenticate the extension

## Step 5: Test the Extension

1. Go to any YouTube video
2. Click the "Add to Smart Playlist" button
3. The extension should now be able to access your YouTube playlists directly

## Troubleshooting

### "Authentication Required" Error
- Make sure you've entered the correct Client ID in the extension options
- Try clicking "Login to YouTube" again in the extension options
- Ensure you've enabled the YouTube Data API in your Google Cloud project

### "Invalid Client ID" Error
- Double-check that you've copied the Client ID correctly
- Make sure you've selected "Chrome Extension" as the application type
- Verify that you've entered the correct extension ID in the OAuth configuration

### "Permission Denied" Error
- Make sure you've granted the necessary permissions during authentication
- Check that your Google Cloud project has the YouTube Data API enabled
- Verify that your Google account has access to YouTube

## Additional Resources

- [Google Cloud Console](https://console.cloud.google.com/)
- [YouTube Data API Documentation](https://developers.google.com/youtube/v3)
- [Chrome Extension Documentation](https://developer.chrome.com/docs/extensions)

For additional help, please file an issue on our GitHub repository. 