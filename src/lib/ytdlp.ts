import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  buildChildEnv,
  resolveFfmpegPath,
  resolveYtDlpPath,
} from "./binaries";
import { formatDuration } from "./formatters";
import type {
  MediaFormat,
  MediaInfo,
  OutputContainer,
  QualityPreset,
  QualityPresetId,
} from "./types";

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
  /\.local$/i,
];

export function validateMediaUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("Please paste a video URL.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("That doesn't look like a valid URL. Make sure it starts with https://");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported.");
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  if (PRIVATE_HOST_PATTERNS.some((pattern) => pattern.test(hostname))) {
    throw new Error("Local or private network URLs are not allowed.");
  }

  return parsed;
}

export function resolveEffectiveCookies(
  userCookies?: string
): string | undefined {
  const direct = userCookies?.trim();
  if (direct) return direct;

  const b64 = process.env.YTDLP_COOKIES_B64?.trim();
  if (b64) {
    try {
      const decoded = Buffer.from(b64, "base64").toString("utf8").trim();
      if (decoded) return decoded;
    } catch {
      // Ignore invalid base64
    }
  }

  const raw = process.env.YTDLP_COOKIES?.trim();
  if (raw) {
    return raw.replace(/\\n/g, "\n");
  }

  return undefined;
}

export async function withTempCookiesFile<T>(
  cookiesText: string | undefined,
  fn: (cookiesPath: string | null) => Promise<T>
): Promise<T> {
  const trimmed = resolveEffectiveCookies(cookiesText);
  if (!trimmed) {
    return fn(null);
  }

  const tmpPath = path.join(
    os.tmpdir(),
    `ytdlp-cookies-${crypto.randomUUID()}.txt`
  );
  await fs.writeFile(tmpPath, trimmed, { encoding: "utf8", mode: 0o600 });
  try {
    return await fn(tmpPath);
  } finally {
    await fs.rm(tmpPath, { force: true }).catch(() => {});
  }
}

const BOT_CHECK_PATTERN =
  /Sign in to confirm you.?re not a bot|cookies-from-browser|confirm your age|Please sign in/i;
const COOKIES_INVALID_PATTERN =
  /cookies are no longer valid|cookies have likely been rotated|account cookies are no longer valid/i;

export const COOKIES_EXPIRED_MESSAGE =
  "YouTube rejected the saved cookies — they have expired or were rotated. Re-export a fresh cookies.txt (from a private/incognito window, then close it) and upload it under Cookies, or update YTDLP_COOKIES_B64 in Vercel.";

export function isBotCheckError(stderr: string): boolean {
  return BOT_CHECK_PATTERN.test(stderr);
}

/** YouTube failures worth retrying with a different player client. */
export function isRetryableYouTubeError(stderr: string): boolean {
  return (
    BOT_CHECK_PATTERN.test(stderr) ||
    /Failed to extract any player response|Requested format is not available|HTTP Error 403/i.test(
      stderr
    )
  );
}

export function hasInvalidCookiesWarning(stderr: string): boolean {
  return COOKIES_INVALID_PATTERN.test(stderr);
}

export function isYouTubeHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === "youtu.be" ||
      host === "youtube.com" ||
      host.endsWith(".youtube.com") ||
      host === "youtube-nocookie.com"
    );
  } catch {
    return false;
  }
}

export interface ExtractionStrategy {
  /** Value passed to --extractor-args, or null for yt-dlp defaults. */
  extractorArgs: string | null;
  /** Whether to send cookies with this attempt. */
  useCookies: boolean;
}

/**
 * Ordered attempts for extraction. YouTube frequently bot-checks datacenter
 * IPs (Vercel, AWS); different player clients and cookie/no-cookie combos get
 * past it at different times, so we fall through them on bot-check errors.
 */
export function extractionStrategies(
  url: string,
  hasCookies: boolean
): ExtractionStrategy[] {
  if (!isYouTubeHost(url)) {
    return [{ extractorArgs: null, useCookies: hasCookies }];
  }
  const noCookieClients = "youtube:player_client=tv_simply,android_vr,web_embedded";
  if (hasCookies) {
    return [
      { extractorArgs: null, useCookies: true },
      { extractorArgs: "youtube:player_client=tv,web_safari,mweb", useCookies: true },
      // Stale cookies can make things worse; try once without them.
      { extractorArgs: noCookieClients, useCookies: false },
    ];
  }
  return [
    { extractorArgs: null, useCookies: false },
    { extractorArgs: noCookieClients, useCookies: false },
  ];
}

export function strategyArgs(
  strategy: ExtractionStrategy,
  cookiesPath: string | null
): string[] {
  const args: string[] = [];
  if (strategy.extractorArgs) {
    args.push("--extractor-args", strategy.extractorArgs);
  }
  if (strategy.useCookies && cookiesPath) {
    args.push("--cookies", cookiesPath);
  }
  return args;
}

/** Final user-facing error after all strategies failed. */
export function finalExtractionError(
  stderr: string,
  context: { usedCookies: boolean; cookiesInvalid: boolean }
): string {
  if (context.cookiesInvalid) return COOKIES_EXPIRED_MESSAGE;
  if (isBotCheckError(stderr) && context.usedCookies) {
    return "YouTube is still blocking this server even with cookies. The cookies are most likely expired — re-export a fresh cookies.txt (private window, then close it) and try again.";
  }
  return normalizeYtDlpError(stderr);
}

export function normalizeYtDlpError(stderr: string): string {
  const clean = stderr
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("ERROR:"))
    .join(" ")
    .replace(/^ERROR:\s*/, "")
    .trim();

  const text = clean || stderr.trim();

  if (BOT_CHECK_PATTERN.test(text)) {
    return "YouTube is asking this cloud server to prove it isn't a bot. Add your YouTube cookies.txt under Cookies to get past it.";
  }
  if (/The web client only works when logged-in/i.test(text)) {
    return "This video requires authentication. Provide cookies under Cookies / Auth to access it.";
  }
  if (/Private video|This video is private/i.test(text)) {
    return "This video is private and cannot be downloaded without access.";
  }
  if (/video (is )?unavailable|This video is no longer available/i.test(text)) {
    return "This video is unavailable or has been removed.";
  }
  if (/Unsupported URL/i.test(text)) {
    return "Unsupported URL — yt-dlp could not find a video extractor for this link.";
  }
  if (/Premieres in|is live|live event will begin/i.test(text)) {
    return "Live or upcoming streams cannot be downloaded cleanly as VOD files yet.";
  }
  if (/No space left on device|Errno 28/i.test(text)) {
    return "Temporary server storage ran out of space for this file (serverless /tmp is limited to ~512 MB). Try a lower resolution (e.g. 720p or 480p) or run locally for large 4K downloads.";
  }
  if (text.length > 260) {
    return `${text.slice(0, 260)}...`;
  }
  return text || "Failed to inspect or download this video.";
}

interface RawYtDlpFormat {
  format_id?: string;
  ext?: string;
  resolution?: string;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  vcodec?: string | null;
  acodec?: string | null;
  filesize?: number | null;
  filesize_approx?: number | null;
  tbr?: number | null;
  vbr?: number | null;
  abr?: number | null;
  format_note?: string | null;
  dynamic_range?: string | null;
  protocol?: string | null;
}

interface RawYtDlpInfo {
  id?: string;
  title?: string;
  description?: string | null;
  thumbnail?: string | null;
  thumbnails?: Array<{ url?: string; width?: number; height?: number }>;
  duration?: number | null;
  duration_string?: string | null;
  uploader?: string | null;
  channel?: string | null;
  channel_url?: string | null;
  webpage_url?: string | null;
  original_url?: string | null;
  extractor_key?: string | null;
  extractor?: string | null;
  view_count?: number | null;
  like_count?: number | null;
  upload_date?: string | null;
  is_live?: boolean | null;
  formats?: RawYtDlpFormat[];
}

function cleanCodec(codec: string | null | undefined): string | null {
  if (!codec || codec === "none") return null;
  if (codec.startsWith("avc1")) return "H.264";
  if (codec.startsWith("vp9") || codec.startsWith("vp09")) return "VP9";
  if (codec.startsWith("av01")) return "AV1";
  if (codec.startsWith("mp4a")) return "AAC";
  if (codec.startsWith("opus")) return "Opus";
  return codec.split(".")[0];
}

function estimateBytes(
  fmt: RawYtDlpFormat,
  durationSeconds: number | null
): number | null {
  if (fmt.filesize && fmt.filesize > 0) return fmt.filesize;
  if (fmt.filesize_approx && fmt.filesize_approx > 0) return fmt.filesize_approx;
  if (fmt.tbr && durationSeconds && durationSeconds > 0) {
    return Math.round(((fmt.tbr * 1000) / 8) * durationSeconds);
  }
  return null;
}

function buildPresets(
  formats: MediaFormat[],
  durationSeconds: number | null
): QualityPreset[] {
  const videoStreams = formats.filter((f) => f.hasVideo && (f.height ?? 0) > 0);
  const audioStreams = formats.filter((f) => f.hasAudio && !f.hasVideo);
  const muxedStreams = formats.filter((f) => f.hasVideo && f.hasAudio);

  const bestAudio = [...audioStreams].sort(
    (a, b) => (b.abr ?? b.tbr ?? 0) - (a.abr ?? a.tbr ?? 0)
  )[0];
  const bestAudioBytes = bestAudio?.filesize ?? null;

  const maxAvailableHeight = videoStreams.reduce(
    (max, f) => Math.max(max, f.height ?? 0),
    0
  );

  const pickBestVideoAtMaxHeight = (maxH?: number): MediaFormat | undefined => {
    const candidates = videoStreams.filter((f) =>
      maxH ? (f.height ?? 0) <= maxH : true
    );
    if (candidates.length === 0) return undefined;
    return [...candidates].sort((a, b) => {
      const hDiff = (b.height ?? 0) - (a.height ?? 0);
      if (hDiff !== 0) return hDiff;
      const fpsDiff = (b.fps ?? 0) - (a.fps ?? 0);
      if (fpsDiff !== 0) return fpsDiff;
      return (b.tbr ?? 0) - (a.tbr ?? 0);
    })[0];
  };

  const estimateCombinedSize = (videoFmt?: MediaFormat): number | null => {
    if (!videoFmt) return null;
    if (videoFmt.hasAudio) return videoFmt.filesize;
    if (videoFmt.filesize && bestAudioBytes) {
      return videoFmt.filesize + bestAudioBytes;
    }
    if (videoFmt.filesize) return videoFmt.filesize;
    if (videoFmt.tbr && durationSeconds) {
      return Math.round(
        (((videoFmt.tbr + (bestAudio?.abr ?? 128)) * 1000) / 8) * durationSeconds
      );
    }
    return null;
  };

  const presets: QualityPreset[] = [];

  const bestVideo = pickBestVideoAtMaxHeight();
  const topMuxed = [...muxedStreams].sort(
    (a, b) => (b.height ?? 0) - (a.height ?? 0)
  )[0];
  const bestRef = bestVideo ?? topMuxed;
  const bestHeight = bestRef?.height;

  presets.push({
    id: "best",
    label: bestHeight ? `Best Available (${bestHeight}p)` : "Best Available Quality",
    badge: bestHeight && bestHeight >= 2160 ? "4K+" : "MAX",
    description: "Highest video & audio streams merged cleanly via FFmpeg",
    kind: "video",
    maxHeight: bestHeight ?? undefined,
    container: "mp4",
    estimatedBytes: estimateCombinedSize(bestRef),
    available: true,
    fps: bestRef?.fps ?? null,
    codecSummary: [bestRef?.vcodec, bestAudio?.acodec ?? bestRef?.acodec]
      .filter(Boolean)
      .join(" + ") || undefined,
  });

  const tiers: Array<{
    id: QualityPresetId;
    height: number;
    label: string;
    badge: string;
    description: string;
  }> = [
    {
      id: "2160",
      height: 2160,
      label: "2160p 4K Ultra HD",
      badge: "4K",
      description: "Crisp 4K resolution with best audio",
    },
    {
      id: "1440",
      height: 1440,
      label: "1440p QHD",
      badge: "2K",
      description: "Sharp 2K desktop quality",
    },
    {
      id: "1080",
      height: 1080,
      label: "1080p Full HD",
      badge: "FHD",
      description: "Ideal balance of clarity and file size",
    },
    {
      id: "720",
      height: 720,
      label: "720p HD",
      badge: "HD",
      description: "Fast download, great for sharing",
    },
    {
      id: "480",
      height: 480,
      label: "480p SD",
      badge: "SD",
      description: "Compact video file for mobile & quick saves",
    },
    {
      id: "360",
      height: 360,
      label: "360p Compact",
      badge: "360p",
      description: "Smallest video footprint",
    },
  ];

  for (const tier of tiers) {
    const exactOrUnder = pickBestVideoAtMaxHeight(tier.height);
    const hasResolution =
      maxAvailableHeight >= tier.height ||
      videoStreams.some(
        (f) => (f.height ?? 0) >= tier.height * 0.85 && (f.height ?? 0) <= tier.height
      );

    if (!hasResolution && tier.height > 720) {
      continue;
    }

    if (exactOrUnder || muxedStreams.length > 0) {
      const ref = exactOrUnder ?? topMuxed;
      presets.push({
        id: tier.id,
        label: tier.label,
        badge: tier.badge,
        description: tier.description,
        kind: "video",
        maxHeight: tier.height,
        container: "mp4",
        estimatedBytes: estimateCombinedSize(ref),
        available: hasResolution || maxAvailableHeight === 0,
        fps: ref?.fps ?? null,
        codecSummary: [ref?.vcodec, bestAudio?.acodec ?? ref?.acodec]
          .filter(Boolean)
          .join(" + ") || undefined,
      });
    }
  }

  presets.push(
    {
      id: "audio-mp3",
      label: "Audio Only — MP3",
      badge: "MP3",
      description: "Extracted high-bitrate MP3 (VBR ~256–320 kbps)",
      kind: "audio",
      container: "mp3",
      estimatedBytes: bestAudioBytes
        ? Math.round(bestAudioBytes * 1.15)
        : durationSeconds
          ? Math.round(((256 * 1000) / 8) * durationSeconds)
          : null,
      available: true,
      codecSummary: "MP3",
    },
    {
      id: "audio-m4a",
      label: "Audio Only — M4A",
      badge: "AAC",
      description: "Lossless container extraction to M4A / AAC",
      kind: "audio",
      container: "m4a",
      estimatedBytes: bestAudioBytes,
      available: true,
      codecSummary: bestAudio?.acodec ?? "AAC",
    }
  );

  return presets;
}

function buildJsRuntimeArgs(): string[] {
  if (process.execPath && path.basename(process.execPath).startsWith("node")) {
    return ["--js-runtimes", `node:${process.execPath}`];
  }
  return ["--js-runtimes", "node"];
}

function runYtDlpCapture(
  bin: string,
  args: string[],
  timeoutMs: number
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { shell: false, env: buildChildEnv() });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      reject(new Error("Timed out waiting for yt-dlp to inspect this URL."));
    }, timeoutMs);

    proc.stdout.on("data", (chunk: Buffer) => stdoutChunks.push(chunk));
    proc.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));
    proc.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        code,
      });
    });
  });
}

export async function fetchMediaInfo(
  rawUrl: string,
  cookiesText?: string
): Promise<MediaInfo> {
  const validUrl = validateMediaUrl(rawUrl);
  const ytDlpBin = await resolveYtDlpPath();

  return withTempCookiesFile(cookiesText, async (cookiesPath) => {
    const strategies = extractionStrategies(validUrl.toString(), Boolean(cookiesPath));
    let lastStderr = "";
    let cookiesInvalid = false;
    let usedCookies = false;
    let stdout = "";
    const deadline = Date.now() + 52_000;

    for (const strategy of strategies) {
      const remaining = deadline - Date.now();
      if (remaining < 8_000) break;
      const args = [
        "--dump-single-json",
        "--no-playlist",
        "--no-cache-dir",
        "--skip-download",
        ...buildJsRuntimeArgs(),
        ...strategyArgs(strategy, cookiesPath),
        validUrl.toString(),
      ];
      if (strategy.useCookies && cookiesPath) usedCookies = true;

      const result = await runYtDlpCapture(
        ytDlpBin,
        args,
        Math.min(40_000, remaining)
      );
      if (strategy.useCookies && hasInvalidCookiesWarning(result.stderr)) {
        cookiesInvalid = true;
      }
      if (result.code === 0 && result.stdout.trim()) {
        stdout = result.stdout;
        break;
      }
      lastStderr = result.stderr;
      if (!isRetryableYouTubeError(result.stderr)) break;
    }

    if (!stdout) {
      throw new Error(
        finalExtractionError(lastStderr, { usedCookies, cookiesInvalid })
      );
    }

    const raw = JSON.parse(stdout) as RawYtDlpInfo;
    const duration = typeof raw.duration === "number" ? raw.duration : null;

    const formats: MediaFormat[] = (raw.formats ?? [])
      .filter((f) => f.format_id && f.ext !== "mhtml")
      .map((f) => {
        const vcodec = cleanCodec(f.vcodec);
        const acodec = cleanCodec(f.acodec);
        const hasVideo = Boolean(vcodec) || (typeof f.height === "number" && f.height > 0);
        const hasAudio = Boolean(acodec);
        const resolution =
          f.height && f.width
            ? `${f.width}x${f.height}`
            : f.resolution ?? (hasVideo ? "Video" : "Audio only");

        return {
          formatId: String(f.format_id),
          ext: f.ext ?? "mp4",
          resolution,
          width: f.width ?? null,
          height: f.height ?? null,
          fps: f.fps ? Math.round(f.fps) : null,
          vcodec,
          acodec,
          hasVideo,
          hasAudio,
          filesize: estimateBytes(f, duration),
          tbr: f.tbr ? Math.round(f.tbr) : null,
          vbr: f.vbr ? Math.round(f.vbr) : null,
          abr: f.abr ? Math.round(f.abr) : null,
          formatNote: f.format_note ?? null,
          dynamicRange: f.dynamic_range ?? null,
          protocol: f.protocol ?? null,
        };
      })
      .sort((a, b) => {
        if (a.hasVideo !== b.hasVideo) return a.hasVideo ? -1 : 1;
        const hDiff = (b.height ?? 0) - (a.height ?? 0);
        if (hDiff !== 0) return hDiff;
        if (a.hasAudio !== b.hasAudio) return a.hasAudio ? -1 : 1;
        return (b.tbr ?? 0) - (a.tbr ?? 0);
      });

    const bestThumb =
      raw.thumbnail ??
      raw.thumbnails
        ?.filter((t) => t.url)
        .sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url ??
      null;

    return {
      id: raw.id ?? crypto.randomUUID(),
      title: raw.title ?? "Untitled Video",
      description: raw.description ? raw.description.slice(0, 400) : null,
      thumbnail: bestThumb,
      duration,
      durationString: raw.duration_string ?? formatDuration(duration),
      uploader: raw.uploader ?? raw.channel ?? null,
      channel: raw.channel ?? raw.uploader ?? null,
      channelUrl: raw.channel_url ?? null,
      webpageUrl: raw.webpage_url ?? validUrl.toString(),
      originalUrl: validUrl.toString(),
      extractor: raw.extractor_key ?? raw.extractor ?? "Web",
      viewCount: raw.view_count ?? null,
      likeCount: raw.like_count ?? null,
      uploadDate: raw.upload_date ?? null,
      isLive: Boolean(raw.is_live),
      presets: buildPresets(formats, duration),
      formats,
    };
  });
}

export function buildYtDlpDownloadArgs(options: {
  url: string;
  outputTemplate: string;
  mode: "preset" | "format";
  presetId?: QualityPresetId;
  formatId?: string;
  container?: OutputContainer;
  cookiesPath?: string | null;
  ffmpegPath?: string | null;
  strategy?: ExtractionStrategy;
}): { args: string[]; expectedContainer: OutputContainer; qualityLabel: string } {
  const args: string[] = [
    "--no-playlist",
    "--no-cache-dir",
    ...buildJsRuntimeArgs(),
    "--newline",
    "--progress",
    "--progress-template",
    "download:DL_PROGRESS:%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s",
    "--no-mtime",
    "--restrict-filenames",
    "-o",
    options.outputTemplate,
  ];

  if (options.ffmpegPath && options.ffmpegPath !== "ffmpeg") {
    args.push("--ffmpeg-location", options.ffmpegPath);
  }

  args.push(
    ...strategyArgs(
      options.strategy ?? { extractorArgs: null, useCookies: true },
      options.cookiesPath ?? null
    )
  );

  let expectedContainer: OutputContainer = options.container ?? "mp4";
  let qualityLabel = "Best Quality";

  if (options.mode === "format" && options.formatId) {
    const safeFormatId = options.formatId.replace(/[^a-zA-Z0-9+._-]/g, "");
    const targetFormat = safeFormatId.includes("+")
      ? safeFormatId
      : `${safeFormatId}+ba/${safeFormatId}`;
    args.push("-f", targetFormat);
    if (
      expectedContainer === "mp4" ||
      expectedContainer === "mkv" ||
      expectedContainer === "webm"
    ) {
      args.push("--merge-output-format", expectedContainer);
    }
    qualityLabel = `Format ${safeFormatId}`;
  } else {
    const preset = options.presetId ?? "best";
    if (preset === "audio-mp3") {
      expectedContainer = "mp3";
      qualityLabel = "Audio MP3";
      args.push("-f", "ba/b[height<=480]/b", "-x", "--audio-format", "mp3", "--audio-quality", "0");
    } else if (preset === "audio-m4a") {
      expectedContainer = "m4a";
      qualityLabel = "Audio M4A";
      args.push("-f", "ba[ext=m4a]/ba/b[height<=480]/b", "-x", "--audio-format", "m4a", "--audio-quality", "0");
    } else {
      const container =
        options.container === "mkv" || options.container === "webm"
          ? options.container
          : "mp4";
      expectedContainer = container;

      if (preset === "best") {
        qualityLabel = "Best Available";
        args.push("-f", "bv*+ba/b");
      } else {
        const h = Number(preset);
        qualityLabel = `${h}p`;
        args.push("-f", `bv*[height<=${h}]+ba/b[height<=${h}]/bv*+ba/b`);
      }

      if (container === "mp4") {
        args.push("-S", "ext:mp4:m4a");
      }
      args.push("--merge-output-format", container);
      if (container === "mp4" || container === "mkv") {
        args.push("--remux-video", container);
      }
    }
  }

  args.push("--embed-metadata", options.url);

  return { args, expectedContainer, qualityLabel };
}

export async function checkToolVersions(): Promise<{
  ytDlp: string | null;
  ffmpeg: string | null;
  serverless: boolean;
  serverCookies: boolean;
}> {
  const runVersion = (cmd: string, arg: string) =>
    new Promise<string | null>((resolve) => {
      const proc = spawn(cmd, [arg], { shell: false, env: buildChildEnv() });
      let out = "";
      proc.stdout.on("data", (d: Buffer) => {
        out += d.toString("utf8");
      });
      proc.on("error", () => resolve(null));
      proc.on("close", (code) => {
        if (code === 0 && out.trim()) {
          resolve(out.trim().split("\n")[0]);
        } else {
          resolve(null);
        }
      });
    });

  const [ytDlpPath, ffmpegPath] = await Promise.all([
    resolveYtDlpPath().catch(() => null),
    resolveFfmpegPath().catch(() => null),
  ]);

  const [ytDlp, ffmpegRaw] = await Promise.all([
    ytDlpPath ? runVersion(ytDlpPath, "--version") : Promise.resolve(null),
    ffmpegPath ? runVersion(ffmpegPath, "-version") : Promise.resolve(null),
  ]);

  const ffmpeg = ffmpegRaw
    ? ffmpegRaw.replace(/^ffmpeg version\s+/i, "").split(" ")[0]
    : null;

  return {
    ytDlp,
    ffmpeg,
    serverless: Boolean(process.env.VERCEL),
    serverCookies: Boolean(resolveEffectiveCookies()),
  };
}
