"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  KeyRound,
  Link2,
  Loader2,
  Moon,
  RotateCw,
  Search,
  Sun,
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
import { CookiesPanel } from "./cookies-panel";
import { DownloadQueue } from "./download-queue";
import { VideoPreviewCard } from "./video-preview-card";

interface HealthInfo {
  ok: boolean;
  ytDlp: string | null;
  ffmpeg: string | null;
  serverless?: boolean;
  serverCookies?: boolean;
}

const SUPPORTED_PLATFORMS = [
  "YouTube",
  "TikTok",
  "Instagram",
  "X",
  "Vimeo",
  "Facebook",
];

const HOW_IT_WORKS = [
  {
    title: "Paste a link",
    body: "Drop any video URL — it's checked automatically the moment you paste.",
  },
  {
    title: "Pick a quality",
    body: "Up to 4K/60fps video, or extract MP3 / M4A audio only.",
  },
  {
    title: "Save the file",
    body: "Video and audio are merged for you and saved with a clean filename.",
  },
];

const COOKIES_STORAGE_KEY = "mg-cookies";
const THEME_STORAGE_KEY = "mg-theme";
const ACTIVE_STATUSES = new Set(["queued", "starting", "downloading", "merging"]);

function looksLikeUrl(text: string): boolean {
  return /^https?:\/\/\S+$/i.test(text.trim());
}

function subscribeToThemeClass(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
}

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string | null) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage unavailable (private mode etc.)
  }
}

export function DownloaderWorkbench() {
  const [url, setUrl] = useState("");
  const [cookiesText, setCookiesText] = useState("");
  const [rememberCookies, setRememberCookies] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [lastInspectedUrl, setLastInspectedUrl] = useState<string | null>(null);

  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [mediaInfo, setMediaInfo] = useState<MediaInfo | null>(null);

  const [isStartingDownload, setIsStartingDownload] = useState(false);
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [clipboardCopied, setClipboardCopied] = useState(false);

  const sourcesRef = useRef<Map<string, EventSource>>(new Map());
  const autoSavedRef = useRef<Set<string>>(new Set());
  const blobUrlsRef = useRef<Map<string, string>>(new Map());
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const payloadsRef = useRef<Map<string, StartDownloadRequest>>(new Map());
  const urlInputRef = useRef<HTMLInputElement>(null);

  const isDark = useSyncExternalStore(
    subscribeToThemeClass,
    () => document.documentElement.classList.contains("dark"),
    () => true
  );

  // Restore remembered cookies after hydration.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const saved = storageGet(COOKIES_STORAGE_KEY);
      if (saved) {
        setCookiesText(saved);
        setRememberCookies(true);
      }
    });
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    storageSet(
      COOKIES_STORAGE_KEY,
      rememberCookies && cookiesText.trim() ? cookiesText : null
    );
  }, [rememberCookies, cookiesText]);

  // Reflect overall progress in the tab title.
  useEffect(() => {
    const active = jobs.filter((j) => ACTIVE_STATUSES.has(j.status));
    const base = "MediaGrab — High-Quality Video Downloader";
    if (active.length === 0) {
      document.title = base;
      return;
    }
    const avg = Math.round(
      active.reduce((sum, j) => sum + j.percent, 0) / active.length
    );
    document.title = `(${avg}%) Downloading… — MediaGrab`;
  }, [jobs]);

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
    storageSet(THEME_STORAGE_KEY, nextDark ? "dark" : "light");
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
      setLastInspectedUrl(raw);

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
      payloadsRef.current.set(jobId, payload);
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
        stage: "Preparing on server",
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
          stage: "Sending to your device",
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
        payloadsRef.current.set(createdJob.id, payload);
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

  const acceptPastedUrl = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      setUrl(trimmed);
      setClipboardCopied(true);
      setTimeout(() => setClipboardCopied(false), 1500);
      void inspectUrl(trimmed);
    },
    [inspectUrl]
  );

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        acceptPastedUrl(text);
      } else {
        urlInputRef.current?.focus();
      }
    } catch {
      urlInputRef.current?.focus();
      setInspectError(
        "Your browser blocked clipboard access. Long-press (or Ctrl/Cmd+V) in the link field to paste."
      );
    }
  };

  // Paste a link anywhere on the page (outside other fields) to inspect it.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable=true]")) return;
      const text = e.clipboardData?.getData("text") ?? "";
      if (looksLikeUrl(text)) {
        e.preventDefault();
        acceptPastedUrl(text);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [acceptPastedUrl]);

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
    payloadsRef.current.delete(jobId);
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
    if (!health?.serverless) {
      await fetch(`/api/download/${encodeURIComponent(jobId)}`, {
        method: "DELETE",
      }).catch(() => {});
    }
  };

  const handleRetryJob = (jobId: string) => {
    const payload = payloadsRef.current.get(jobId);
    if (!payload) return;
    void handleRemoveJob(jobId);
    void startDownload(payload);
  };

  const handleClearFinished = () => {
    for (const job of jobs) {
      if (!ACTIVE_STATUSES.has(job.status)) void handleRemoveJob(job.id);
    }
  };

  const youtubeDetected = isYouTubeUrl(url);
  const isCookieError =
    inspectError != null && /cookie|bot|sign in|verification/i.test(inspectError);

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden">
      {/* Ambient gradient */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_80%_50%_at_50%_-15%,oklch(0.6_0.2_285/0.18),transparent)]"
      />

      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandLogo className="size-8 shrink-0 drop-shadow-sm" />
            <span className="text-base font-semibold tracking-tight">
              MediaGrab
            </span>
          </Link>

          <div className="flex items-center gap-1.5">
            {health && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <span
                      tabIndex={0}
                      className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  }
                >
                  <span
                    className={`size-2 rounded-full ${
                      health.ok ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                  />
                  <span className="hidden sm:inline">
                    {health.ok ? "Online" : "Degraded"}
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  yt-dlp {health.ytDlp ?? "missing"} · ffmpeg{" "}
                  {health.ffmpeg ?? "missing"}
                  {health.serverCookies ? " · server cookies on" : ""}
                </TooltipContent>
              </Tooltip>
            )}

            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
              onClick={toggleTheme}
            >
              {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-14">
        {/* Hero */}
        <section className="space-y-6 text-center">
          <div className="space-y-3">
            <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-5xl">
              Paste a link.{" "}
              <span className="bg-gradient-to-r from-indigo-500 via-violet-500 to-pink-500 bg-clip-text text-transparent">
                Get the video.
              </span>
            </h1>
            <p className="mx-auto max-w-xl text-pretty text-sm text-muted-foreground sm:text-base">
              Download YouTube and 1,000+ other sites in up to 4K — or grab
              just the audio as MP3.
            </p>
          </div>

          <Card className="mx-auto max-w-3xl border-border/80 bg-card/80 shadow-xl shadow-primary/5 backdrop-blur-sm">
            <CardContent className="space-y-3 p-3 sm:p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void inspectUrl();
                }}
                className="flex flex-col gap-2.5 sm:flex-row"
              >
                <div className="relative flex-1">
                  <div className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-muted-foreground">
                    {youtubeDetected ? (
                      <YouTubeIcon className="size-4 text-red-500" />
                    ) : (
                      <Link2 className="size-4" />
                    )}
                  </div>
                  <Input
                    ref={urlInputRef}
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    enterKeyHint="go"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    onPaste={(e) => {
                      const text = e.clipboardData.getData("text");
                      if (looksLikeUrl(text)) {
                        e.preventDefault();
                        acceptPastedUrl(text);
                      }
                    }}
                    placeholder="Paste a YouTube or video link"
                    aria-label="Video URL"
                    className="h-12 pr-24 pl-10 text-base sm:text-sm"
                  />
                  <div className="absolute inset-y-0 right-2 flex items-center gap-1">
                    {url && (
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        aria-label="Clear link"
                        onClick={() => {
                          setUrl("");
                          setInspectError(null);
                          urlInputRef.current?.focus();
                        }}
                      >
                        <X className="size-3.5" />
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void handlePasteClipboard()}
                      className="gap-1"
                    >
                      {clipboardCopied ? (
                        <Check className="size-3.5 text-emerald-500" />
                      ) : (
                        <ClipboardPaste className="size-3.5" />
                      )}
                      Paste
                    </Button>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button
                    type="submit"
                    size="lg"
                    disabled={isInspecting || !url.trim()}
                    className="h-12 flex-1 gap-2 px-5 text-sm font-medium sm:flex-initial"
                  >
                    {isInspecting ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Search className="size-4" />
                    )}
                    {isInspecting ? "Checking…" : "Get video"}
                  </Button>

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          size="lg"
                          variant="outline"
                          disabled={isStartingDownload || !url.trim()}
                          onClick={handleQuickBestDownload}
                          aria-label="Quick download in best quality"
                          className="h-12 gap-1.5 px-3.5"
                        />
                      }
                    >
                      <Zap className="size-4 text-amber-500" />
                      <span>Best</span>
                    </TooltipTrigger>
                    <TooltipContent>
                      Skip options — download the best MP4 right away
                    </TooltipContent>
                  </Tooltip>
                </div>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
                <p className="text-[11px]">
                  Works with {SUPPORTED_PLATFORMS.join(" · ")} & more
                </p>

                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  aria-expanded={showAdvanced}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <KeyRound className="size-3" />
                  Cookies
                  {cookiesText.trim() && (
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                  )}
                  {showAdvanced ? (
                    <ChevronUp className="size-3" />
                  ) : (
                    <ChevronDown className="size-3" />
                  )}
                </button>
              </div>

              {showAdvanced && (
                <CookiesPanel
                  cookiesText={cookiesText}
                  onChange={setCookiesText}
                  remember={rememberCookies}
                  onRememberChange={setRememberCookies}
                  serverCookies={Boolean(health?.serverCookies)}
                />
              )}
            </CardContent>
          </Card>
        </section>

        {inspectError && (
          <Alert
            variant="destructive"
            className="mx-auto max-w-3xl animate-in fade-in slide-in-from-top-1"
          >
            <AlertCircle className="size-4" />
            <AlertTitle>
              {isCookieError ? "YouTube blocked this request" : "Couldn't get that video"}
            </AlertTitle>
            <AlertDescription className="space-y-3">
              <p>{inspectError}</p>
              <div className="flex flex-wrap gap-2">
                {isCookieError && !showAdvanced && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowAdvanced(true)}
                    className="gap-1.5"
                  >
                    <KeyRound className="size-3.5" />
                    Add cookies
                  </Button>
                )}
                {lastInspectedUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isInspecting}
                    onClick={() => void inspectUrl(lastInspectedUrl)}
                    className="gap-1.5"
                  >
                    <RotateCw className="size-3.5" />
                    Try again
                  </Button>
                )}
              </div>
            </AlertDescription>
          </Alert>
        )}

        {isInspecting && (
          <Card
            aria-busy="true"
            aria-label="Loading video details"
            className="overflow-hidden border-border/70 bg-card/70"
          >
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

        {!isInspecting && mediaInfo && (
          <VideoPreviewCard
            key={mediaInfo.originalUrl}
            info={mediaInfo}
            isStartingDownload={isStartingDownload}
            onDownloadPreset={handleDownloadPreset}
            onDownloadFormat={handleDownloadFormat}
          />
        )}

        <DownloadQueue
          jobs={jobs}
          onSaveFile={triggerFileSave}
          onRemoveJob={handleRemoveJob}
          onRetryJob={handleRetryJob}
          onClearFinished={handleClearFinished}
        />

        {!isInspecting && !mediaInfo && jobs.length === 0 && !inspectError && (
          <section
            aria-label="How it works"
            className="mx-auto grid w-full max-w-3xl gap-3 pt-2 sm:grid-cols-3"
          >
            {HOW_IT_WORKS.map((step, idx) => (
              <div
                key={step.title}
                className="space-y-1.5 rounded-xl border border-border/60 bg-card/40 p-4 text-left"
              >
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary/15 font-mono text-xs font-semibold text-primary">
                  {idx + 1}
                </span>
                <h3 className="text-sm font-medium">{step.title}</h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {step.body}
                </p>
              </div>
            ))}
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
            Only download content you have the right to use.
          </p>
        </div>
      </footer>
    </div>
  );
}
