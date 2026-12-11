import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import {
  buildChildEnv,
  resolveFfmpegPath,
  resolveYtDlpPath,
} from "@/lib/binaries";
import type { StartDownloadRequest } from "@/lib/types";
import {
  buildYtDlpDownloadArgs,
  extractionStrategies,
  finalExtractionError,
  hasInvalidCookiesWarning,
  isRetryableYouTubeError,
  resolveEffectiveCookies,
  validateMediaUrl,
} from "@/lib/ytdlp";

export const maxDuration = 60;

const MIME_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mkv": "video/x-matroska",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".opus": "audio/opus",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
};

async function pruneStaleStreamDirs() {
  const cutoff = Date.now() - 5 * 60 * 1000;
  try {
    const entries = await fsp.readdir(os.tmpdir(), { withFileTypes: true });
    await Promise.all(
      entries
        .filter((e) => e.isDirectory() && e.name.startsWith("social-dl-stream-"))
        .map(async (e) => {
          const full = path.join(os.tmpdir(), e.name);
          const st = await fsp.stat(full).catch(() => null);
          if (st && st.mtimeMs < cutoff) {
            await fsp.rm(full, { recursive: true, force: true }).catch(() => {});
          }
        })
    );
  } catch {
    // Best-effort cleanup
  }
}

function runYtDlp(
  bin: string,
  args: string[],
  signal: AbortSignal
): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { shell: false, env: buildChildEnv() });
    const stderrChunks: Buffer[] = [];
    const abortHandler = () => proc.kill("SIGTERM");
    signal.addEventListener("abort", abortHandler, { once: true });

    proc.stderr.on("data", (c: Buffer) => stderrChunks.push(c));
    proc.on("error", (err) => {
      signal.removeEventListener("abort", abortHandler);
      reject(err);
    });
    proc.on("close", (code) => {
      signal.removeEventListener("abort", abortHandler);
      resolve({ code, stderr: Buffer.concat(stderrChunks).toString("utf8") });
    });
  });
}

async function clearPartialOutput(workDir: string) {
  const entries = await fsp.readdir(workDir).catch(() => [] as string[]);
  await Promise.all(
    entries
      .filter((name) => name !== "cookies.txt")
      .map((name) =>
        fsp.rm(path.join(workDir, name), { recursive: true, force: true })
      )
  );
}

export async function POST(request: Request) {
  const workDir = path.join(os.tmpdir(), `social-dl-stream-${crypto.randomUUID()}`);
  await pruneStaleStreamDirs();

  try {
    const body = (await request.json()) as Partial<StartDownloadRequest>;
    if (!body.url || typeof body.url !== "string") {
      return NextResponse.json(
        { error: "Video URL is required." },
        { status: 400 }
      );
    }

    const validUrl = validateMediaUrl(body.url);
    await fsp.mkdir(workDir, { recursive: true });

    let cookiesPath: string | null = null;
    const effectiveCookies = resolveEffectiveCookies(body.cookiesText);
    if (effectiveCookies) {
      cookiesPath = path.join(workDir, "cookies.txt");
      await fsp.writeFile(cookiesPath, effectiveCookies, {
        encoding: "utf8",
        mode: 0o600,
      });
    }

    const [ytDlpBin, ffmpegPath] = await Promise.all([
      resolveYtDlpPath(),
      resolveFfmpegPath(),
    ]);

    const outputTemplate = path.join(workDir, "%(title).120B.%(ext)s");
    const strategies = extractionStrategies(validUrl.toString(), Boolean(cookiesPath));
    let lastStderr = "";
    let usedCookies = false;
    let cookiesInvalid = false;
    let succeeded = false;

    for (const strategy of strategies) {
      if (request.signal.aborted) break;
      const { args } = buildYtDlpDownloadArgs({
        url: validUrl.toString(),
        outputTemplate,
        mode: body.mode === "format" ? "format" : "preset",
        presetId: body.presetId ?? "best",
        formatId: body.formatId,
        container: body.container,
        cookiesPath,
        ffmpegPath,
        strategy,
      });
      if (strategy.useCookies && cookiesPath) usedCookies = true;

      const result = await runYtDlp(ytDlpBin, args, request.signal);
      if (strategy.useCookies && hasInvalidCookiesWarning(result.stderr)) {
        cookiesInvalid = true;
      }
      if (result.code === 0) {
        succeeded = true;
        break;
      }
      lastStderr = result.stderr;
      if (!isRetryableYouTubeError(result.stderr)) break;
      await clearPartialOutput(workDir);
    }

    if (!succeeded) {
      throw new Error(
        finalExtractionError(lastStderr, { usedCookies, cookiesInvalid })
      );
    }

    const files = await fsp.readdir(workDir);
    const mediaFiles = files.filter(
      (f) => !f.endsWith(".part") && !f.endsWith(".ytdl") && f !== "cookies.txt"
    );
    if (mediaFiles.length === 0) {
      throw new Error("Download completed, but output file was not found.");
    }

    const stats = await Promise.all(
      mediaFiles.map(async (name) => {
        const full = path.join(workDir, name);
        const st = await fsp.stat(full);
        return { name, full, size: st.size };
      })
    );
    stats.sort((a, b) => b.size - a.size);
    const primary = stats[0];

    const ext = path.extname(primary.name).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
    const asciiFallback = primary.name.replace(/[^\x20-\x7E]/g, "_");
    const encodedName = encodeURIComponent(primary.name);

    const nodeStream = fs.createReadStream(primary.full);
    const cleanup = () => {
      void fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
    };
    nodeStream.once("close", cleanup);
    nodeStream.once("error", cleanup);

    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

    return new Response(webStream, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(primary.size),
        "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedName}`,
        "X-Filename": encodedName,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
    const message =
      err instanceof Error ? err.message : "Failed to download media.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
