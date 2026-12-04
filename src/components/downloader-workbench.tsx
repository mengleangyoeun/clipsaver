"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Download,
  KeyRound,
  Link2,
  Loader2,
  Moon,
  Search,
  Sparkles,
  Sun,
  Terminal,
  X,
  Zap,
} from "lucide-react";

function YouTubeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814ZM9.545 15.568V8.432L15.818 12l-6.273 3.568Z" />
    </svg>
  );
}
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { isYouTubeUrl } from "@/lib/formatters";
import type {
  DownloadJob,
  MediaFormat,
  MediaInfo,
  OutputContainer,
  QualityPreset,
  StartDownloadRequest,
} from "@/lib/types";
import { BrandLogo } from "./brand-logo";
import { DownloadQueue } from "./download-queue";
import { VideoPreviewCard } from "./video-preview-card";

interface HealthInfo {
  ok: boolean;
  ytDlp: string | null;
  ffmpeg: string | null;
  serverless?: boolean;
}

const SUPPORTED_PLATFORMS = [
  "YouTube & Shorts",
  "4K / 60fps",
  "Vimeo",
  "TikTok",
  "Instagram",
  "X / Twitter",
  "1000+ yt-dlp sites",
];

export function DownloaderWorkbench() {
  const [url, setUrl] = useState("");
  const [cookiesText, setCookiesText] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [mediaInfo, setMediaInfo] = useState<MediaInfo | null>(null);

  const [isStartingDownload, setIsStartingDownload] = useState(false);
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [isDark, setIsDark] = useState(true);
  const [clipboardCopied, setClipboardCopied] = useState(false);

  const sourcesRef = useRef<Map<string, EventSource>>(new Map());
  const autoSavedRef = useRef<Set<string>>(new Set());
  const blobUrlsRef = useRef<Map<string, string>>(new Map());
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());

  const triggerFileSave = useCallback(
    (jobId: string, filename?: string | null) => {
      const blobUrl = blobUrlsRef.current.get(jobId);
      const anchor = document.createElement("a");
      anchor.href = blobUrl ?? `/api/download/${encodeURIComponent(jobId)}/file`;
      if (filename) {
        anchor.download = filename;
      }
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    },
    []
  );

  const subscribeToJob = useCallback(
    (jobId: string) => {
      if (sourcesRef.current.has(jobId)) return;

      const es = new EventSource(`/api/download/${encodeURIComponent(jobId)}/events`);
      sourcesRef.current.set(jobId, es);

      es.onmessage = (event) => {
        try {
          const updated = JSON.parse(event.data) as DownloadJob;
          setJobs((prev) => {
            const idx = prev.findIndex((j) => j.id === updated.id);
            if (idx === -1) return [updated, ...prev];
            const next = [...prev];
            next[idx] = updated;
            return next;
          });

          if (
            updated.status === "completed" &&
            !autoSavedRef.current.has(updated.id)
          ) {
            autoSavedRef.current.add(updated.id);
            triggerFileSave(updated.id, updated.filename);
          }

          if (
            updated.status === "completed" ||
            updated.status === "failed" ||
            updated.status === "cancelled"
          ) {
            es.close();
            sourcesRef.current.delete(jobId);
          }
        } catch {
          // Ignore malformed keepalive or JSON parse glitches
        }
      };

      es.onerror = () => {
        es.close();
        sourcesRef.current.delete(jobId);
      };
    },
    [triggerFileSave]
  );

  useEffect(() => {
    const sources = sourcesRef.current;
    const blobUrls = blobUrlsRef.current;
    const aborts = abortControllersRef.current;

    fetch("/api/health")
      .then((r) => r.json())
      .then((data: HealthInfo) => {
        setHealth(data);
        if (!data.serverless) {
          fetch("/api/download")
            .then((r) => r.json())
            .then((d: { jobs?: DownloadJob[] }) => {
              if (Array.isArray(d.jobs)) {
                setJobs(d.jobs);
                for (const job of d.jobs) {
                  if (job.status === "completed") {
                    autoSavedRef.current.add(job.id);
                  } else if (
                    job.status === "queued" ||
                    job.status === "starting" ||
                    job.status === "downloading" ||
                    job.status === "merging"
                  ) {
                    subscribeToJob(job.id);
                  }
                }
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {});

    return () => {
      for (const es of sources.values()) {
        es.close();
      }
      sources.clear();
      for (const ctrl of aborts.values()) {
        ctrl.abort();
      }
      aborts.clear();
      for (const urlObj of blobUrls.values()) {
        URL.revokeObjectURL(urlObj);
      }
      blobUrls.clear();
    };
  }, [subscribeToJob]);

  const toggleTheme = () => {
    const root = document.documentElement;
    const nextDark = !isDark;
    root.classList.toggle("dark", nextDark);
    setIsDark(nextDark);
  };

  const inspectUrl = useCallback(
    async (targetUrl?: string) => {
      const raw = (targetUrl ?? url).trim();
      if (!raw) {
        setInspectError("Paste a video URL first.");
        return;
      }

      setInspectError(null);
      setIsInspecting(true);

      try {
        const res = await fetch("/api/info", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: raw,
            cookiesText: cookiesText.trim() || undefined,
          }),
        });

        const data = (await res.json()) as MediaInfo & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Failed to inspect this link.");
        }

        setMediaInfo(data);
      } catch (err) {
        setMediaInfo(null);
        setInspectError(
          err instanceof Error ? err.message : "Could not inspect this URL."
        );
      } finally {
        setIsInspecting(false);
      }
    },
    [url, cookiesText]
  );

  const startServerlessStream = useCallback(
    async (payload: StartDownloadRequest) => {
      const jobId = crypto.randomUUID();
      const controller = new AbortController();
      abortControllersRef.current.set(jobId, controller);

      const now = Date.now();
      const initialJob: DownloadJob = {
        id: jobId,
        url: payload.url,
        title: payload.title?.trim() || payload.url,
        thumbnail: payload.thumbnail ?? null,
        extractor: payload.extractor ?? "Web",
        qualityLabel: payload.qualityLabel ?? "Best",
        container: payload.container ?? "mp4",
        status: "starting",
        stage: "Fetching & merging stream on serverless worker...",
        percent: 5,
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

      setJobs((prev) => [initialJob, ...prev]);

      const patchJob = (patch: Partial<DownloadJob>) => {
        setJobs((prev) =>
          prev.map((j) =>
            j.id === jobId ? { ...j, ...patch, updatedAt: Date.now() } : j
          )
        );
      };

      try {
        const res = await fetch("/api/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            ...payload,
            cookiesText: cookiesText.trim() || undefined,
          }),
        });

        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(errData.error || `Download failed (HTTP ${res.status}).`);
        }

        const totalBytesHeader = Number(res.headers.get("Content-Length") || "0");
        const xFilename = res.headers.get("X-Filename");
        const filename = xFilename
          ? decodeURIComponent(xFilename)
          : `download.${payload.container ?? "mp4"}`;

        if (!res.body) {
          throw new Error("Server returned an empty response stream.");
        }

        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;

        patchJob({
          status: "downloading",
          stage: "Streaming file to your browser...",
          totalBytes: totalBytesHeader > 0 ? totalBytesHeader : null,
          percent: 15,
        });

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            const pct =
              totalBytesHeader > 0
                ? Math.min(99, Math.round((received / totalBytesHeader) * 100))
                : 50;
            patchJob({
              status: "downloading",
              downloadedBytes: received,
              percent: pct,
            });
          }
        }

        const blob = new Blob(chunks as BlobPart[], {
          type: res.headers.get("Content-Type") ?? "application/octet-stream",
        });
        const blobUrl = URL.createObjectURL(blob);
        blobUrlsRef.current.set(jobId, blobUrl);

        patchJob({
          status: "completed",
          stage: "Ready to save",
          percent: 100,
          filename,
          fileSize: blob.size,
        });

        triggerFileSave(jobId, filename);
      } catch (err) {
        if (controller.signal.aborted) return;
        patchJob({
          status: "failed",
          stage: "Download failed",
          error:
            err instanceof Error ? err.message : "Failed to download media.",
        });
      } finally {
        abortControllersRef.current.delete(jobId);
      }
    },
    [cookiesText, triggerFileSave]
  );

  const startDownload = useCallback(
    async (payload: StartDownloadRequest) => {
      if (health?.serverless) {
        await startServerlessStream(payload);
        return;
      }

      setIsStartingDownload(true);
      setInspectError(null);

      try {
        const res = await fetch("/api/download", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            cookiesText: cookiesText.trim() || undefined,
          }),
        });

        const data = (await res.json()) as {
          job?: DownloadJob;
          error?: string;
        };

        if (!res.ok || !data.job) {
          throw new Error(data.error || "Could not start download.");
        }

        const createdJob = data.job;
        setJobs((prev) => [createdJob, ...prev]);
        subscribeToJob(createdJob.id);
      } catch (err) {
        setInspectError(
          err instanceof Error ? err.message : "Failed to start download."
        );
      } finally {
        setIsStartingDownload(false);
      }
    },
    [cookiesText, health?.serverless, startServerlessStream, subscribeToJob]
  );

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setUrl(text.trim());
        setClipboardCopied(true);
        setTimeout(() => setClipboardCopied(false), 1500);
        void inspectUrl(text.trim());
      }
    } catch {
      setInspectError(
        "Clipboard access was blocked by the browser. Press Ctrl+V / Cmd+V in the URL field."
      );
    }
  };

  const handleQuickBestDownload = () => {
    const target = url.trim();
    if (!target) {
      setInspectError("Paste a video URL first.");
      return;
    }

    void startDownload({
      url: target,
      title: mediaInfo?.originalUrl === target ? mediaInfo.title : target,
      thumbnail:
        mediaInfo?.originalUrl === target ? mediaInfo.thumbnail : null,
      extractor:
        mediaInfo?.originalUrl === target
          ? mediaInfo.extractor
          : isYouTubeUrl(target)
            ? "Youtube"
            : "Web",
      mode: "preset",
      presetId: "best",
      container: "mp4",
      qualityLabel: "Best MP4",
    });
  };

  const handleDownloadPreset = (
    preset: QualityPreset,
    container: OutputContainer
  ) => {
    if (!mediaInfo) return;
    void startDownload({
      url: mediaInfo.originalUrl,
      title: mediaInfo.title,
      thumbnail: mediaInfo.thumbnail,
      extractor: mediaInfo.extractor,
      mode: "preset",
      presetId: preset.id,
      container,
      qualityLabel: preset.label,
    });
  };

  const handleDownloadFormat = (
    format: MediaFormat,
    container: OutputContainer
  ) => {
    if (!mediaInfo) return;
    const label = format.height ? `${format.height}p` : format.resolution;
    void startDownload({
      url: mediaInfo.originalUrl,
      title: mediaInfo.title,
      thumbnail: mediaInfo.thumbnail,
      extractor: mediaInfo.extractor,
      mode: "format",
      formatId: format.formatId,
      container,
      qualityLabel: `${label} (${format.formatId})`,
    });
  };

  const handleRemoveJob = async (jobId: string) => {
    const ctrl = abortControllersRef.current.get(jobId);
    if (ctrl) {
      ctrl.abort();
      abortControllersRef.current.delete(jobId);
    }
    const blobUrl = blobUrlsRef.current.get(jobId);
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
      blobUrlsRef.current.delete(jobId);
    }
    const es = sourcesRef.current.get(jobId);
    if (es) {
      es.close();
      sourcesRef.current.delete(jobId);
    }
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
    if (!health?.serverless) {
      await fetch(`/api/download/${encodeURIComponent(jobId)}`, {
        method: "DELETE",
      }).catch(() => {});
    }
  };

  const youtubeDetected = isYouTubeUrl(url);

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden">
      {/* Ambient radial gradient */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_80%_50%_at_50%_-15%,oklch(0.6_0.2_260/0.16),transparent)]"
      />

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="size-8 shrink-0 drop-shadow-sm" />
            <span className="text-base font-semibold tracking-tight">
              MediaGrab
            </span>
            <Badge
              variant="secondary"
              className="hidden text-[11px] font-normal sm:inline-flex"
            >
              4K Video & Audio Studio
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            {health && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Badge
                      variant="outline"
                      className="hidden gap-1.5 font-mono text-[11px] sm:inline-flex"
                    />
                  }
                >
                  <span
                    className={`size-2 rounded-full ${
                      health.ok ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                  />
                  {health.ytDlp ? `yt-dlp ${health.ytDlp}` : "yt-dlp missing"}
                </TooltipTrigger>
                <TooltipContent>
                  yt-dlp: {health.ytDlp ?? "not found"} • ffmpeg:{" "}
                  {health.ffmpeg ?? "not found"}
                </TooltipContent>
              </Tooltip>
            )}

            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Toggle theme"
              onClick={toggleTheme}
            >
              {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
        {/* Hero */}
        <section className="space-y-5 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-muted/40 px-3 py-1 text-xs text-muted-foreground">
            <YouTubeIcon className="size-3.5 text-red-500" />
            <span>Built for YouTube 4K & 1000+ video sites</span>
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Paste a link. Download in full quality.
            </h1>
            <p className="mx-auto max-w-2xl text-sm text-muted-foreground sm:text-base">
              Inspect available streams up to 4K/8K 60fps, automatically merge
              video and audio with FFmpeg, or extract clean MP3 & M4A audio.
            </p>
          </div>

          {/* URL Paste Form */}
          <Card className="mx-auto max-w-3xl border-border/80 bg-card/80 shadow-lg backdrop-blur-sm">
            <CardContent className="space-y-3 p-3.5 sm:p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void inspectUrl();
                }}
                className="flex flex-col gap-2.5 sm:flex-row"
              >
                <div className="relative flex-1">
                  <div className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">
                    {youtubeDetected ? (
                      <YouTubeIcon className="size-4 text-red-500" />
                    ) : (
                      <Link2 className="size-4" />
                    )}
                  </div>
                  <Input
                    type="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=... or any video link"
                    aria-label="Video URL"
                    className="h-11 pr-20 pl-9 text-sm"
                  />
                  <div className="absolute inset-y-0 right-1.5 flex items-center gap-1">
                    {url && (
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        aria-label="Clear URL"
                        onClick={() => {
                          setUrl("");
                          setInspectError(null);
                        }}
                      >
                        <X className="size-3.5" />
                      </Button>
                    )}
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="xs"
                            variant="secondary"
                            onClick={() => void handlePasteClipboard()}
                            className="gap-1"
                          />
                        }
                      >
                        {clipboardCopied ? (
                          <Check className="size-3 text-emerald-500" />
                        ) : (
                          <ClipboardPaste className="size-3" />
                        )}
                        <span className="hidden sm:inline">Paste</span>
                      </TooltipTrigger>
                      <TooltipContent>
                        Paste URL from clipboard & inspect
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button
                    type="submit"
                    size="lg"
                    disabled={isInspecting}
                    className="h-11 flex-1 gap-2 px-5 font-medium sm:flex-initial"
                  >
                    {isInspecting ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Search className="size-4" />
                    )}
                    Inspect
                  </Button>

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          size="lg"
                          variant="secondary"
                          disabled={isStartingDownload || !url.trim()}
                          onClick={handleQuickBestDownload}
                          className="h-11 gap-1.5 px-3.5"
                        />
                      }
                    >
                      <Zap className="size-4 text-amber-400" />
                      <span className="hidden md:inline">Quick Best</span>
                    </TooltipTrigger>
                    <TooltipContent>
                      Download highest quality MP4 right away
                    </TooltipContent>
                  </Tooltip>
                </div>
              </form>

              {/* Footer controls inside search card */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
                <div className="flex flex-wrap items-center gap-1.5">
                  {SUPPORTED_PLATFORMS.map((platform) => (
                    <span
                      key={platform}
                      className="rounded-md bg-muted/60 px-2 py-0.5 text-[11px]"
                    >
                      {platform}
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  <KeyRound className="size-3" />
                  <span>Cookies / Auth</span>
                  {showAdvanced ? (
                    <ChevronUp className="size-3" />
                  ) : (
                    <ChevronDown className="size-3" />
                  )}
                </button>
              </div>

              {showAdvanced && (
                <div className="space-y-2 rounded-lg border border-border/60 bg-muted/30 p-3 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="cookies-input"
                      className="text-xs font-medium text-foreground"
                    >
                      Netscape cookies.txt (optional)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <label className="inline-flex cursor-pointer items-center rounded-md border border-border bg-background/80 px-2 py-1 text-[11px] font-medium hover:bg-muted">
                        Upload .txt
                        <input
                          type="file"
                          accept=".txt,text/plain"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            void file.text().then((txt) => setCookiesText(txt));
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {cookiesText && (
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          onClick={() => setCookiesText("")}
                        >
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Only needed if a site requires sign-in or YouTube asks for
                    verification on your server IP. Sent only with your request
                    and deleted immediately after extraction.
                  </p>
                  <textarea
                    id="cookies-input"
                    value={cookiesText}
                    onChange={(e) => setCookiesText(e.target.value)}
                    rows={3}
                    placeholder="# Netscape HTTP Cookie File..."
                    className="w-full rounded-md border border-input bg-background/70 px-3 py-2 font-mono text-xs outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {/* Error Alert */}
        {inspectError && (
          <Alert variant="destructive" className="mx-auto max-w-3xl">
            <AlertCircle className="size-4" />
            <AlertTitle>Couldn&apos;t process link</AlertTitle>
            <AlertDescription className="space-y-2.5">
              <p>{inspectError}</p>
              {/cookies|verification/i.test(inspectError) && !showAdvanced && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setShowAdvanced(true)}
                  className="gap-1.5"
                >
                  <KeyRound className="size-3" />
                  Open Cookies / Auth
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}

        {/* Loading Skeleton */}
        {isInspecting && (
          <Card className="overflow-hidden border-border/70 bg-card/70">
            <div className="grid gap-0 lg:grid-cols-[360px_1fr]">
              <div className="space-y-4 p-5">
                <Skeleton className="aspect-video w-full rounded-lg" />
                <Skeleton className="h-5 w-4/5" />
                <Skeleton className="h-4 w-1/2" />
              </div>
              <div className="space-y-4 p-5">
                <Skeleton className="h-6 w-48" />
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <Skeleton key={idx} className="h-16 w-full rounded-xl" />
                  ))}
                </div>
              </div>
            </div>
          </Card>
        )}

        {/* Video Preview & Quality Picker */}
        {!isInspecting && mediaInfo && (
          <VideoPreviewCard
            info={mediaInfo}
            isStartingDownload={isStartingDownload}
            onDownloadPreset={handleDownloadPreset}
            onDownloadFormat={handleDownloadFormat}
          />
        )}

        {/* Download Queue */}
        <DownloadQueue
          jobs={jobs}
          onSaveFile={triggerFileSave}
          onRemoveJob={handleRemoveJob}
        />

        {/* Empty-state helper cards before first inspection */}
        {!isInspecting && !mediaInfo && jobs.length === 0 && (
          <section className="mx-auto grid w-full max-w-3xl gap-3 pt-2 sm:grid-cols-3">
            <Card className="border-border/60 bg-card/40">
              <CardContent className="space-y-1.5 p-4">
                <Sparkles className="size-4 text-primary" />
                <h3 className="text-sm font-medium">Up to 4K & 60fps</h3>
                <p className="text-xs text-muted-foreground">
                  Picks the highest video and audio streams and merges them
                  losslessly via FFmpeg.
                </p>
              </CardContent>
            </Card>
            <Card className="border-border/60 bg-card/40">
              <CardContent className="space-y-1.5 p-4">
                <Terminal className="size-4 text-emerald-400" />
                <h3 className="text-sm font-medium">Real-Time Progress</h3>
                <p className="text-xs text-muted-foreground">
                  Live download speed, ETA, and FFmpeg muxing progress streamed
                  over SSE.
                </p>
              </CardContent>
            </Card>
            <Card className="border-border/60 bg-card/40">
              <CardContent className="space-y-1.5 p-4">
                <Download className="size-4 text-amber-400" />
                <h3 className="text-sm font-medium">Direct Browser Save</h3>
                <p className="text-xs text-muted-foreground">
                  Clean filenames with embedded metadata, delivered straight to
                  your Downloads folder.
                </p>
              </CardContent>
            </Card>
          </section>
        )}
      </main>

      <footer className="border-t border-border/60 bg-background/60 py-5 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <p className="flex items-center gap-1.5">
            <span>Created by</span>
            <a
              href="https://github.com/mengleangyoeun"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-foreground transition-colors hover:text-primary"
            >
              mengleangyoeun
            </a>
            <span className="text-muted-foreground/70">x</span>
            <span className="bg-gradient-to-r from-indigo-400 via-violet-400 to-pink-400 bg-clip-text font-semibold text-transparent">
              hydrogen
            </span>
          </p>
          <p className="text-[11px] text-muted-foreground/80">
            Powered by Next.js, shadcn/ui, yt-dlp &amp; FFmpeg
          </p>
        </div>
      </footer>
    </div>
  );
}
