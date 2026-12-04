import { spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import ffmpegStatic from "ffmpeg-static";

const LINUX_YTDLP_URL =
  "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux";

let cachedYtDlpPath: string | null = null;
let cachedFfmpegPath: string | null = null;

async function isExecutable(filePath: string): Promise<boolean> {
  try {
    await fsp.access(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function commandExistsOnPath(cmd: string, arg: string): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn(cmd, [arg], { shell: false });
    proc.on("error", () => resolve(false));
    proc.on("close", (code) => resolve(code === 0));
  });
}

export async function resolveYtDlpPath(): Promise<string> {
  if (
    cachedYtDlpPath &&
    (cachedYtDlpPath === "yt-dlp" ||
      fs.existsSync(/*turbopackIgnore: true*/ cachedYtDlpPath))
  ) {
    return cachedYtDlpPath;
  }

  const envPath = process.env.YTDLP_PATH?.trim();
  if (envPath && (await isExecutable(envPath))) {
    cachedYtDlpPath = envPath;
    return envPath;
  }

  const bundledPath = path.join(process.cwd(), "bin", "yt-dlp");
  if (fs.existsSync(bundledPath)) {
    if (await isExecutable(bundledPath)) {
      cachedYtDlpPath = bundledPath;
      return bundledPath;
    }
    const tmpCopy = path.join(os.tmpdir(), "bin", "yt-dlp");
    await fsp.mkdir(path.dirname(tmpCopy), { recursive: true });
    await fsp.copyFile(bundledPath, tmpCopy);
    await fsp.chmod(tmpCopy, 0o755);
    cachedYtDlpPath = tmpCopy;
    return tmpCopy;
  }

  if (await commandExistsOnPath("yt-dlp", "--version")) {
    cachedYtDlpPath = "yt-dlp";
    return "yt-dlp";
  }

  const tmpPath = path.join(os.tmpdir(), "bin", "yt-dlp");
  if (await isExecutable(tmpPath)) {
    cachedYtDlpPath = tmpPath;
    return tmpPath;
  }

  if (process.platform === "linux" && process.arch === "x64") {
    await fsp.mkdir(path.dirname(tmpPath), { recursive: true });
    const res = await fetch(LINUX_YTDLP_URL, { redirect: "follow" });
    if (!res.ok) {
      throw new Error(`Could not download yt-dlp runtime (HTTP ${res.status}).`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    await fsp.writeFile(tmpPath, buf, { mode: 0o755 });
    await fsp.chmod(tmpPath, 0o755);
    cachedYtDlpPath = tmpPath;
    return tmpPath;
  }

  throw new Error(
    "yt-dlp binary not found. Install yt-dlp on your system PATH or set YTDLP_PATH."
  );
}

export async function resolveFfmpegPath(): Promise<string | null> {
  if (
    cachedFfmpegPath &&
    (cachedFfmpegPath === "ffmpeg" ||
      fs.existsSync(/*turbopackIgnore: true*/ cachedFfmpegPath))
  ) {
    return cachedFfmpegPath;
  }

  const envPath = process.env.FFMPEG_PATH?.trim();
  if (envPath && (await isExecutable(envPath))) {
    cachedFfmpegPath = envPath;
    return envPath;
  }

  if (
    typeof ffmpegStatic === "string" &&
    fs.existsSync(/*turbopackIgnore: true*/ ffmpegStatic)
  ) {
    if (await isExecutable(ffmpegStatic)) {
      cachedFfmpegPath = ffmpegStatic;
      return ffmpegStatic;
    }
    const tmpCopy = path.join(os.tmpdir(), "bin", "ffmpeg");
    await fsp.mkdir(path.dirname(tmpCopy), { recursive: true });
    await fsp.copyFile(ffmpegStatic, tmpCopy);
    await fsp.chmod(tmpCopy, 0o755);
    cachedFfmpegPath = tmpCopy;
    return tmpCopy;
  }

  if (await commandExistsOnPath("ffmpeg", "-version")) {
    cachedFfmpegPath = "ffmpeg";
    return "ffmpeg";
  }

  return null;
}

export function buildChildEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PYTHONUNBUFFERED: "1",
    HOME: process.env.VERCEL ? os.tmpdir() : process.env.HOME ?? os.tmpdir(),
    XDG_CACHE_HOME: path.join(os.tmpdir(), "ytdlp-cache"),
  };
}
