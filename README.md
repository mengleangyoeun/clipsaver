# ClipSaver

A fast, modern web downloader for YouTube and 1000+ video platforms built with **Next.js 16**, **shadcn/ui**, **Tailwind CSS v4**, **yt-dlp**, and **FFmpeg**.

Created by **mengleangyoeun x hydrogen**.

## Features

- **Paste & Inspect** any YouTube, Shorts, Vimeo, TikTok, Instagram, X, or direct media URL
- **High-Quality Presets** up to 4K/8K 60fps (`MP4`, `MKV`, `WebM`) with automatic FFmpeg video+audio merging
- **Audio Extraction** to `MP3` and `M4A`
- **Raw Stream Explorer** to pick exact `yt-dlp` format IDs, codecs, and bitrates
- **Live SSE Progress Queue** showing real-time percentage, download speed, ETA, and FFmpeg muxing stage
- **Optional Cookies Support** for authenticated or bot-gated links

## Requirements

- Node.js 20+
- `pnpm`
- [`yt-dlp`](https://github.com/yt-dlp/yt-dlp) and [`ffmpeg`](https://ffmpeg.org/) installed on the host `PATH`

## Run Locally

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Deployment Note (Vercel vs. Self-Hosted / Docker / VPS)

- **UI & Frontend**: Deploys directly to Vercel as a Next.js App Router app.
- **Video Extraction & Merging API (`/api/info`, `/api/download`)**: Requires `yt-dlp`, `ffmpeg`, persistent in-memory job state, and temporary disk space for merging 4K streams. Standard Vercel Serverless Functions do **not** include `yt-dlp`/`ffmpeg` binaries and enforce short execution timeouts/stateless invocations, so for full downloading functionality in production, host the app on a Node.js server/VPS, Railway, Fly.io, or Docker container with `yt-dlp` and `ffmpeg` installed.
