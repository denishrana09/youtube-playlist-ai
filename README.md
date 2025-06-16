# YouTube Smart Playlist Organizer

A browser extension that uses AI to categorize YouTube videos into appropriate playlists, making your YouTube experience more organized and efficient.

## Features

- 🧠 **AI-Powered Categorization**: Uses OpenAI API to analyze video content and suggest appropriate playlists
- 🎯 **Intelligent Suggestions**: Recommends existing playlists or suggests creating new ones based on video content
- 🔍 **Works Everywhere**: Adds smart buttons to video thumbnails on home page, search results, and watch pages
- 🔄 **Quick Organization**: One-click access to add videos to the right playlist
- ⚙️ **Customizable**: Manage your default playlist categories and preferences

## Todo

- [ ] Remove "Add to Playlist" button from Playlists page
- [ ] Fix button placement for different pages like videos, playlists, home feed, search, side suggestions, channel videos, channel home page
- [ ] styling file with global color codes to change color anytime easily
- [ ] integrate openAI key for testing
- [ ] options page to same dark theme
- [ ] landing page
- [ ] deploy to chrome web store
- [ ] deployment

## Installation

### Development Version

1. Clone this repository:

   ```
   git clone https://github.com/yourusername/youtube-smart-playlist.git
   ```

2. Install dependencies:

   ```
   npm install
   ```

3. Build the extension:

   ```
   npm run build
   ```

4. Load the extension in Chrome:
   - Open Chrome and navigate to `chrome://extensions/`
   - Enable "Developer mode"
   - Click "Load unpacked" and select the `dist` folder

### Production Version

Coming soon to the Chrome Web Store!

## Setup

1. After installing the extension, click on the extension icon in your browser toolbar
2. Click "Open Settings" to configure your OpenAI API key
3. Enter your OpenAI API key (required for AI-powered suggestions)
4. Customize your default playlists if desired
5. Start browsing YouTube and use the Smart Playlist buttons to organize your videos!

## Usage

### From Video Thumbnails

- Hover over any video thumbnail on YouTube's home page, search results, or recommendations
- Click the "Smart Playlist" button that appears
- The extension will analyze the video and suggest appropriate playlists
- Select a suggested playlist or create a new one

### From Watch Page

- While watching a video, click the "Add to Smart Playlist" button below the video
- Follow the suggestions to add the video to an appropriate playlist

### From Extension Popup

- Click the extension icon in your browser toolbar while on a YouTube page
- Click "Add to Smart Playlist" to categorize the current video

## Privacy & Data Usage

- Your OpenAI API key is stored locally and is only used to communicate with the OpenAI API
- Only video titles and channel names are sent to OpenAI for analysis
- No personal browsing data is collected or shared with third parties
- All playlist management is done through YouTube's official API

## Development

This extension is built with:

- TypeScript for type-safe code
- React for UI components
- Vite for fast building and development
- Chrome Extensions Manifest V3

### Project Structure

```
youtube-smart-playlist/
├── src/
│   ├── assets/           # CSS and other assets
│   ├── components/       # React components
│   ├── background.ts     # Extension background script
│   ├── content-script.ts # Content script injected into YouTube
│   ├── popup.tsx         # Popup UI entry point
│   └── options.tsx       # Options page entry point
├── public/               # Static assets
├── manifest.json         # Extension manifest
└── vite.config.ts        # Build configuration
```

### Extension Files

These are the Chrome extension files:

- `popup.html` & `options.html` - The extension popup and options pages
- `src/popup.tsx` & `src/options.tsx` - Entry points for the extension
- `src/chrome-extension/popup/index.tsx` & `src/chrome-extension/options/index.tsx` - The actual components
- `src/background.ts` - Extension background script
- `src/content-script.ts` - Content script injected into YouTube pages

### Commands

- `npm run dev`: Start development server
- `npm run build`: Build production version
- `npm run preview`: Preview built extension
- `npm run lint`: Run linters

## Future Enhancements

- YouTube API integration for direct playlist management
- User feedback loop for improving AI suggestions
- Local categorization to reduce API dependency
- Bulk organization features for multiple videos
- Statistics dashboard for organization insights

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Acknowledgments

- This project was inspired by the need to better organize YouTube's "Watch Later" playlist
- Thanks to OpenAI for providing the API that powers our suggestions

---

Made with ❤️ for YouTube power users
