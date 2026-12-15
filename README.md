# PennyReel — Topic-to-Video Studio

A full-stack vertical (`9:16`) video pipeline that takes a single topic, runs live Google Search research, gathers relevant photography and user files, synthesizes a **Hindi (Indian accent)** (plus Hinglish & Indian English) voiceover, and renders an interactive, downloadable short-form video for YouTube Shorts, Instagram Reels, and TikTok.

## Key Features

- **Web-Grounded Research (`POST /api/pipeline/research`)**: Uses Gemini (`gemini-4-hydrogen`) with Google Search grounding to collect verified facts, statistics, clickable source links, a 6-scene vertical script, and an interactive viewer quiz.
- **Automated Media & File Collection (`POST /api/pipeline/media`)**: Searches Wikimedia Commons for relevant real photography (served through a CORS-safe, allowlist-validated server proxy) and supports uploading your own `.txt`/`.md`/`.csv` research notes and `.png`/`.jpg`/`.webp` images.
- **Hindi (Indian Accent) Voiceover (`POST /api/pipeline/voiceover`)**: Synthesizes per-scene WAV narration via Gemini 3.8 TTS (`gemini-3.8-flash-lite-tts`), automatically syncing each scene's duration and captions to the spoken audio.
- **Interactive `9:16` Video Player & Export**: Smooth 60fps HTML5 Canvas video engine with Ken Burns camera motion, cross-dissolves, Devanagari + Latin subtitles, ducking background audio, chapter jumps, interactive quiz, and one-click `.mp4`/`.webm` browser export via `MediaRecorder`.
- **Centralized Configuration (`src/config.ts`)**: All non-secret settings—AI models, TTS voices, language prompts, video dimensions/FPS/bitrate, cache limits, and allowlisted media hosts—are maintained in one file.

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, HTML5 Canvas, Web Audio API, `MediaRecorder`
- **Backend**: Node.js, Express, `@google/genai` SDK (strictly server-side), Vite middleware in development

## Prerequisites

- Node.js `>= 20`
- A Google Gemini API key (free tier or billing-enabled for higher TTS/research quotas)

## Local Setup

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy the example environment file and add your own Gemini API key:

   ```bash
   cp .env.example .env
   ```

   Edit `.env`:

   ```env
   GEMINI_API_KEY="your-gemini-api-key"
   PORT=3000
   APP_URL="http://localhost:3000"
   ```

   > **Security note:** `.env` is excluded by `.gitignore` and must never be committed to Git. API keys are only ever read on the server inside `server.ts`.

3. **Start the development server**

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000` in your browser.

## Configuration

All application-level, non-secret settings live in **`src/config.ts`**:

| Section | What You Can Customize |
| --- | --- |
| `APP_CONFIG` | App title, default port, default voice/language, quick topic presets, and `autoGenerateVoiceoverOnLoad` (`false` by default to conserve TTS quota). |
| `GEMINI_CONFIG` | Research model (`gemini-4-hydrogen`), TTS model (`gemini-3.8-flash-lite-tts`), narrator voices, language options, voice style prompts, batch size, and retry settings. |
| `VIDEO_CONFIG` | Canvas resolution (`720x1280`), export FPS (`30`), video bitrate, transition timing, audio ducking levels, and export codecs. |
| `MEDIA_CONFIG` | Wikimedia Commons API endpoint, strict `allowedImageProxyHosts` allowlist, upload limits, and bounded in-memory cache sizes. |
| `API_ROUTES` | REST route paths shared between client and Express backend. |

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Runs Express + Vite development server on port `3000` |
| `npm run build` | Builds the production frontend bundle into `dist/` |
| `npm run start` | Starts the server in production mode |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |

## Uploading to Git

Before pushing to a remote repository, confirm no `.env` files or secrets are tracked:

```bash
git init
git status
git add .
git commit -m "Initial commit: PennyReel topic-to-video studio"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

## License

Apache-2.0
