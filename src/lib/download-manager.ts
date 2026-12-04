import { type ChildProcess, spawn } from "node:child_process";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { DownloadJob, StartDownloadRequest } from "./types";
import {
  buildChildEnv,
  resolveFfmpegPath,
  resolveYtDlpPath,
} from "./binaries";
import {
  buildYtDlpDownloadArgs,
  normalizeYtDlpError,
  resolveEffectiveCookies,
  validateMediaUrl,
} from "./ytdlp";

interface InternalJobRecord {
  job: DownloadJob;
  workDir: string;
  filePath: string | null;
  process: ChildProcess | null;
  cookiesPath: string | null;
}

const JOB_TTL_MS = 45 * 60 * 1000;
const BASE_TEMP_DIR = path.join(os.tmpdir(), "social-downloader-jobs");

class DownloadManager {
  private jobs = new Map<string, InternalJobRecord>();
  private emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(100);
    setInterval(() => {
      void this.cleanupExpired();
    }, 5 * 60 * 1000).unref();
  }

  public listJobs(): DownloadJob[] {
    return Array.from(this.jobs.values())
      .map((r) => ({ ...r.job }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  public getJob(jobId: string): DownloadJob | null {
    const rec = this.jobs.get(jobId);
    return rec ? { ...rec.job } : null;
  }

  public getFileInfo(jobId: string): {
    filePath: string;
    filename: string;
    fileSize: number;
  } | null {
    const rec = this.jobs.get(jobId);
    if (
      !rec ||
      rec.job.status !== "completed" ||
      !rec.filePath ||
      !rec.job.filename
    ) {
      return null;
    }
    return {
      filePath: rec.filePath,
      filename: rec.job.filename,
      fileSize: rec.job.fileSize ?? 0,
    };
  }

  public subscribe(
    jobId: string,
    listener: (job: DownloadJob) => void
  ): () => void {
    const eventName = `job:${jobId}`;
    this.emitter.on(eventName, listener);
    return () => {
      this.emitter.off(eventName, listener);
    };
  }

  private emitUpdate(rec: InternalJobRecord) {
    rec.job.updatedAt = Date.now();
    this.emitter.emit(`job:${rec.job.id}`, { ...rec.job });
  }

  public async startJob(req: StartDownloadRequest): Promise<DownloadJob> {
    const validUrl = validateMediaUrl(req.url);
    const id = crypto.randomUUID();
    const workDir = path.join(BASE_TEMP_DIR, id);
    await fs.mkdir(workDir, { recursive: true });

    let cookiesPath: string | null = null;
    const effectiveCookies = resolveEffectiveCookies(req.cookiesText);
    if (effectiveCookies) {
      cookiesPath = path.join(workDir, "cookies.txt");
      await fs.writeFile(cookiesPath, effectiveCookies, {
        encoding: "utf8",
        mode: 0o600,
      });
    }

    const [ytDlpBin, ffmpegPath] = await Promise.all([
      resolveYtDlpPath(),
      resolveFfmpegPath(),
    ]);

    const outputTemplate = path.join(workDir, "%(title).120B.%(ext)s");
    const { args, expectedContainer, qualityLabel } = buildYtDlpDownloadArgs({
      url: validUrl.toString(),
      outputTemplate,
      mode: req.mode,
      presetId: req.presetId,
      formatId: req.formatId,
      container: req.container,
      cookiesPath,
      ffmpegPath,
    });

    const now = Date.now();
    const job: DownloadJob = {
      id,
      url: validUrl.toString(),
      title: req.title?.trim() || "Preparing download...",
      thumbnail: req.thumbnail ?? null,
      extractor: req.extractor ?? "Web",
      qualityLabel: req.qualityLabel ?? qualityLabel,
      container: expectedContainer,
      status: "starting",
      stage: "Connecting to media stream...",
      percent: 0,
      speed: null,
      eta: null,
      downloadedBytes: null,
      totalBytes: null,
      filename: null,
      fileSize: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    };

    const rec: InternalJobRecord = {
      job,
      workDir,
      filePath: null,
      process: null,
      cookiesPath,
    };

    this.jobs.set(id, rec);
    this.runProcess(rec, ytDlpBin, args);
    return { ...job };
  }

  private runProcess(rec: InternalJobRecord, ytDlpBin: string, args: string[]) {
    const proc = spawn(ytDlpBin, args, {
      shell: false,
      env: buildChildEnv(),
    });
    rec.process = proc;

    let stdoutBuffer = "";
    const stderrLines: string[] = [];

    const handleLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      if (trimmed.startsWith("DL_PROGRESS:")) {
        const payload = trimmed.slice("DL_PROGRESS:".length);
        const [pctStr, speedStr, etaStr, dlBytesStr, totalStr, estStr] =
          payload.split("|");

        const parsedPct = Number.parseFloat((pctStr ?? "").replace("%", "").trim());
        const dlBytes = Number.parseInt(dlBytesStr ?? "", 10);
        const totalBytes = Number.parseInt(totalStr || estStr || "", 10);

        rec.job.status = "downloading";
        rec.job.stage = "Downloading media streams...";
        if (Number.isFinite(parsedPct)) {
          rec.job.percent = Math.min(99, Math.max(0, parsedPct));
        }
        rec.job.speed =
          speedStr && speedStr !== "NA" && speedStr.trim() !== "Unknown B/s"
            ? speedStr.trim()
            : rec.job.speed;
        rec.job.eta =
          etaStr && etaStr !== "NA" && etaStr.trim() !== "Unknown"
            ? etaStr.trim()
            : rec.job.eta;
        if (Number.isFinite(dlBytes)) rec.job.downloadedBytes = dlBytes;
        if (Number.isFinite(totalBytes)) rec.job.totalBytes = totalBytes;
        this.emitUpdate(rec);
        return;
      }

      if (
        trimmed.startsWith("[Merger]") ||
        trimmed.startsWith("[ffmpeg]") ||
        trimmed.startsWith("[VideoRemuxer]")
      ) {
        rec.job.status = "merging";
        rec.job.stage = "Merging & remuxing with FFmpeg...";
        rec.job.percent = 99;
        rec.job.speed = null;
        rec.job.eta = null;
        this.emitUpdate(rec);
        return;
      }

      if (trimmed.startsWith("[ExtractAudio]")) {
        rec.job.status = "merging";
        rec.job.stage = "Extracting & encoding audio with FFmpeg...";
        rec.job.percent = 99;
        rec.job.speed = null;
        rec.job.eta = null;
        this.emitUpdate(rec);
        return;
      }

      if (trimmed.startsWith("[Metadata]")) {
        rec.job.status = "merging";
        rec.job.stage = "Embedding metadata tags...";
        rec.job.percent = 99;
        rec.job.speed = null;
        rec.job.eta = null;
        this.emitUpdate(rec);
      }
    };

    proc.stdout.on("data", (chunk: Buffer) => {
      stdoutBuffer += chunk.toString("utf8");
      const parts = stdoutBuffer.split(/\r?\n|\r/);
      stdoutBuffer = parts.pop() ?? "";
      for (const part of parts) {
        handleLine(part);
      }
    });

    proc.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      for (const line of text.split(/\r?\n/)) {
        if (line.trim()) stderrLines.push(line.trim());
      }
    });

    proc.on("error", (err) => {
      rec.process = null;
      rec.job.status = "failed";
      rec.job.stage = "Failed";
      rec.job.error = err.message;
      this.emitUpdate(rec);
    });

    proc.on("close", async (code) => {
      rec.process = null;
      if (stdoutBuffer) handleLine(stdoutBuffer);

      if (rec.cookiesPath) {
        await fs.rm(rec.cookiesPath, { force: true }).catch(() => {});
        rec.cookiesPath = null;
      }

      if (rec.job.status === "cancelled") {
        await fs.rm(rec.workDir, { recursive: true, force: true }).catch(() => {});
        this.emitUpdate(rec);
        return;
      }

      if (code !== 0) {
        rec.job.status = "failed";
        rec.job.stage = "Download failed";
        rec.job.error = normalizeYtDlpError(stderrLines.join("\n"));
        await fs.rm(rec.workDir, { recursive: true, force: true }).catch(() => {});
        this.emitUpdate(rec);
        return;
      }

      try {
        const files = await fs.readdir(rec.workDir);
        const mediaFiles = files.filter(
          (f) =>
            !f.endsWith(".part") &&
            !f.endsWith(".ytdl") &&
            f !== "cookies.txt"
        );

        if (mediaFiles.length === 0) {
          throw new Error("Download completed, but output file was not found.");
        }

        const stats = await Promise.all(
          mediaFiles.map(async (name) => {
            const full = path.join(rec.workDir, name);
            const st = await fs.stat(full);
            return { name, full, size: st.size };
          })
        );
        stats.sort((a, b) => b.size - a.size);
        const primary = stats[0];

        rec.filePath = primary.full;
        rec.job.filename = primary.name;
        rec.job.fileSize = primary.size;
        rec.job.percent = 100;
        rec.job.speed = null;
        rec.job.eta = null;
        rec.job.status = "completed";
        rec.job.stage = "Ready to save";
        this.emitUpdate(rec);
      } catch (err) {
        rec.job.status = "failed";
        rec.job.stage = "Output error";
        rec.job.error =
          err instanceof Error ? err.message : "Could not read output file.";
        this.emitUpdate(rec);
      }
    });
  }

  public async cancelOrRemoveJob(jobId: string): Promise<boolean> {
    const rec = this.jobs.get(jobId);
    if (!rec) return false;

    if (rec.process) {
      rec.job.status = "cancelled";
      rec.job.stage = "Cancelled";
      rec.process.kill("SIGTERM");
      setTimeout(() => {
        if (rec.process) rec.process.kill("SIGKILL");
      }, 2000).unref();
      this.emitUpdate(rec);
    }

    this.jobs.delete(jobId);
    await fs.rm(rec.workDir, { recursive: true, force: true }).catch(() => {});
    return true;
  }

  private async cleanupExpired() {
    const cutoff = Date.now() - JOB_TTL_MS;
    for (const [id, rec] of this.jobs.entries()) {
      if (!rec.process && rec.job.updatedAt < cutoff) {
        this.jobs.delete(id);
        await fs.rm(rec.workDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  }
}

const globalForManager = globalThis as typeof globalThis & {
  __socialDownloaderManager?: DownloadManager;
};

export const downloadManager =
  globalForManager.__socialDownloaderManager ?? new DownloadManager();

if (!globalForManager.__socialDownloaderManager) {
  globalForManager.__socialDownloaderManager = downloadManager;
}
