# YouTube Smart Playlist Organizer

A Chrome extension that puts a button on YouTube videos. Click it, and it suggests which of your own playlists the video belongs in, or a new one when that fits better. Click a playlist to add the video; you can add it to several.

It is a personal tool. There is no server: everything runs in your browser and talks directly to Google and, if you add a key, OpenRouter.

## Set up

You need Node.js 24 or newer.

1. **Create a Google client.** In the [Google Cloud Console](https://console.cloud.google.com/), create a project, enable **YouTube Data API v3**, and create an OAuth client of type **Web application**.
2. **Add the client to `.env`:**

   ```
   VITE_OAUTH_CLIENT_ID=...
   VITE_OAUTH_CLIENT_SECRET=...
   ```

3. **Build:** `npm install`, then `npm run build`.
4. **Load it.** Open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and choose the `dist` folder.
5. **Allow the redirect.** Copy the extension's ID from that page. In the Google client, add `https://<extension-id>.chromiumapp.org/oauth2` as an authorized redirect URI.
6. **Sign in.** Click the extension's icon to open settings. For AI suggestions, add a key from [OpenRouter](https://openrouter.ai/settings/keys); it is free. Without one you choose the playlist yourself.

The client secret is built into the extension, so do not share your `dist` folder.

## Limits

- Each Google Cloud project gets 10,000 units a day. Adding a video costs 50, so that is about 200 videos a day.
- The API cannot read or change Watch Later.
- OpenRouter's free models allow 50 requests a day, or 1,000 if you have ever bought at least 10 credits. Opening the dialog uses at least one.

## AI models

You choose up to 3 models in settings. They are asked in order: if one fails or has not answered within 6 seconds, the next is asked too, and the first answer wins. So a slow model can use more than one request.

The defaults are free. Free models come and go; `npm run test:live` reports defaults that are gone. Paid models use your OpenRouter credit.

## What is sent where

- **Google:** requests to read your playlists and to add videos.
- **OpenRouter and the company behind the model that answers, only with a key:** the video's title, channel, tags and the first 500 characters of its description, your playlist names, and up to 5 video titles from each playlist. Your OpenRouter privacy settings decide whether free models may train on it.

## Develop

| Command             | What it does                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| `npm run dev`       | Rebuilds `dist` when the source changes                                                        |
| `npm run typecheck` | Checks types                                                                                   |
| `npm run lint`      | Checks code rules                                                                              |
| `npm test`          | Unit tests                                                                                     |
| `npm run test:e2e`  | Runs the extension in an isolated browser against fake APIs                                    |
| `npm run test:live` | Checks that the buttons still appear on the real YouTube, and that the free models still exist |

The browser tests need Playwright's Chromium: `npx playwright-core install chromium`.

- `src/background`: sign-in, YouTube API and AI suggestion
- `src/content`: the buttons and the dialog on YouTube
- `src/options`: the settings page
- `src/messages.ts`: what the pages can ask the background worker to do
- `static`: manifest, icons, HTML and CSS, copied as they are
