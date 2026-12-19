# Guide for AI agents

Read this first. It explains what this project is, why it is built this way, and what is still open. Setup steps and the command list are in [README.md](README.md).

Last updated: 2026-12-19. When you change something described here, update this file in the same commit.

## What it is

A Chrome extension (Manifest V3) that adds a button to YouTube videos. The button opens a dialog where an AI suggests which of the user's own playlists the video belongs in. One click adds the video, and it can go into several playlists.

It is a personal tool for its owner, not a public product. There is no server: the browser talks directly to Google and OpenRouter.

## How the owner wants to work

- **Work on your own.** Build, run and test everything yourself. Ask only when a decision is really the owner's. Choose sensible defaults and report them afterwards.
- **Remove before adding.** The first version was dropped as sloppy AI-generated code. Keep the code small. No frameworks or options without a clear need.
- **Meaningful design.** Plain and useful, never decorative "AI-looking" UI. Look at screenshots in light and dark mode before calling UI work done.
- **Git:** work on a branch, and merge and push only when the owner says so. No AI attribution in commits or pull requests.
- **This repository is public.** Never commit the owner's playlist links, video lists or keys. Personal files go in `local/`, which git ignores.

## How it works

1. `src/content/index.ts` puts the button on video cards and on the watch page.
2. `src/content/dialog.ts` opens the dialog and asks the background worker for the video and all playlists. They are shown right away.
3. The dialog then asks for suggestions, which appear above the list when they are ready.
4. `src/background/index.ts` receives every request and passes it to one of these:
   - `auth.ts`: Google sign-in and token renewal
   - `youtube.ts`: YouTube Data API calls
   - `samples.ts`: up to 5 video titles per playlist, cached
   - `suggest.ts`: the AI prompt, the request and the order in which models are tried

Shared by the pages and the worker:

- `src/messages.ts`: every action with its input and output. Start here to add one.
- `src/models.ts`: default models, and which OpenRouter models can be chosen.

`src/options/options.ts` is the settings page. `static/` is copied as it is. `build.mjs` bundles with esbuild.

Stored in `chrome.storage.local`, only on this device: `session` (Google tokens), `openRouterKey`, `models` (missing means the defaults) and `samples`.

## Decisions and their reasons

| Decision                                                        | Reason                                                                                            |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Playlists show before the AI answers                            | Free models can be slow or fail. Choosing by hand must always work.                               |
| The next model starts after 6 seconds, not only after a failure | A slow model never triggers a normal fallback. The first answer wins. The cost is extra requests. |
| Models get `effort: low`                                        | Many think at their maximum level by default, which made suggestions very slow.                   |
| The prompt includes titles from each playlist                   | Names alone say too little about what a playlist is for.                                          |
| The suggestion area has a fixed height                          | The list must not move under the mouse, or the user adds to the wrong playlist.                   |
| Creating a playlist and adding the video are two steps          | A retry must not create the playlist twice.                                                       |
| Sign-in uses `launchWebAuthFlow`, not `getAuthToken`            | It lets the user pick a brand channel.                                                            |
| The dialog is in a shadow root and stops key events             | YouTube's styles leak in otherwise, and typing triggers its shortcuts.                            |
| Video IDs are read on click                                     | YouTube reuses card elements for other videos.                                                    |
| Page text is set as text, never as HTML                         | Titles are written by strangers.                                                                  |

## Limits you cannot change

- **YouTube quota:** 10,000 units a day for the whole Google project. Adding a video or creating a playlist costs 50; a read costs 1.
- **Watch Later** cannot be read or changed through the API. Google's rules forbid API clients to scrape YouTube pages instead.
- **YouTube data** may be kept for 30 days at most, so `samples` expire.
- **Free OpenRouter models:** 20 requests a minute and 50 a day, or 1,000 a day after buying 10 credits. OpenRouter accepts at most 3 models in one `models` list; the extension now sends one model per request.
- **The Google client secret is inside `dist`.** That is acceptable for personal use only. Never publish `dist`.

## Testing

- `npm test`: fast unit tests with fake network and storage.
- `npm run test:e2e`: the real extension in an isolated browser, with fake YouTube and AI.
- `npm run test:live`: checks on the real YouTube, logged out, that the buttons still appear, and that the default models still exist and are free. Run it first when buttons go missing.

Also run `npm run typecheck`, `npm run lint` and `npm run format:check`. These checks do not depend on each other and can run at the same time. There is no CI.

Good to know:

- Tests never need `.env`, a login or a key. Keep it that way.
- Installed Google Chrome cannot load extensions from the command line. Playwright's Chromium can. `playwright-core` is pinned, because each version needs its own browser build.
- After a rebuild, the owner must reload the extension in `chrome://extensions` and refresh open YouTube tabs.
- Not covered by automated tests: real Google sign-in, writes to real playlists, and the home page and Watch Later page when signed in. Never test with the owner's own browser profile.

## Model comparison

Measured on 2026-12-19 with the extension's own code, on 72 real programming videos and 8 playlists. "Right" means the first suggestion matched a sorting that an AI made from the titles, so treat it as a guide rather than the truth.

| Model                                                            | Answered | First suggestion right | Typical time | Slowest 10%     |
| ---------------------------------------------------------------- | -------- | ---------------------- | ------------ | --------------- |
| `prime-intellect/intellect-4:free`                               | 9 of 9   | 100%                   | 2.2 s        | 9.9 s           |
| `mistralai/mistral-5-flash` (paid, about $0.15 per 1,000 videos) | 40 of 45 | 90%                    | 1.6 s        | 2.5 s           |
| `z-ai/glm-5.3:free`                                              | 2 of 6   | too few answers        | 2.3 s        | too few answers |

- The two free models were tried on only a few videos, to save the daily limit. The other four requests to GLM were refused because it was busy or over its limit.
- The paid model stopped when the account ran out of credit. Eight other paid models were refused from the start for that reason, and a ninth answered only twice, so they are not compared yet.
- To repeat it: `node local/benchmark.mts`. The script, its video list and its results are only on the owner's computer. It needs `OPENROUTER_API_KEY` in `.env`, uses up to 18 free requests and stops at $0.50.

## Open points

1. Compare the paid models once the OpenRouter account has credit, then recommend a first choice.
2. `z-ai/glm-5.3:free` was often busy. Look for a better free backup.
3. The dialog does not show which playlists already contain the video.
4. The code for sorting many videos at once was never written. The owner's playlists are already organized, so ask before building it.

## History

- **March to July 2025:** first version, built with AI. Its AI was never switched on: a development flag returned random categories.
- **December 2026:** rebuilt from scratch. React, Tailwind, Vite and the popup were removed and tests were added. Then came free OpenRouter models, several suggestions per video, new playlist names, model choice and the new settings page.
