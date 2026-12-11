"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ArrowRight, Loader2, Moon, Sun, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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
import { PlatformIcons } from "./platform-icons";
import { VideoPreviewCard } from "./video-preview-card";

interface HealthInfo {
  ok: boolean;
  ytDlp: string | null;
  ffmpeg: string | null;
  serverless?: boolean;
  serverCookies?: boolean;
}



const COOKIES_STORAGE_KEY = "cs-cookies";
const THEME_STORAGE_KEY = "cs-theme";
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
    const base = "ClipSaver — Save any video";
    if (active.length === 0) {
      document.title = base;
      return;
    }
    const avg = Math.round(
      active.reduce((sum, j) => sum + j.percent, 0) / active.length
    );
    document.title = `(${avg}%) Downloading… — ClipSaver`;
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

  // Support shareable links: /?url=<video link> inspects it on load.
  useEffect(() => {
    const shared = new URLSearchParams(window.location.search).get("url");
    if (!shared || !looksLikeUrl(shared)) return;
    const id = requestAnimationFrame(() => {
      setUrl(shared);
      void inspectUrl(shared);
    });
    return () => cancelAnimationFrame(id);
    // Run once on load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const isCookieError =
    inspectError != null && /cookie|bot|sign in|verification/i.test(inspectError);

  const showIntro = !isInspecting && !mediaInfo && jobs.length === 0;
  // Landing stays a narrow centered column; results use the full width on desktop.
  const column = showIntro ? "mx-auto w-full max-w-2xl" : "w-full";

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-14 w-full max-w-5xl items-center sm:h-16 justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 text-[15px] font-semibold tracking-tight"
        >
          <BrandLogo className="size-6" />
          ClipSaver
        </Link>

        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((v) => !v)}
            className="gap-1.5 text-muted-foreground"
          >
            Cookies
            {cookiesText.trim() && (
              <span aria-label="loaded" className="size-1.5 rounded-full bg-foreground" />
            )}
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
            onClick={toggleTheme}
            className="text-muted-foreground"
          >
            {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 pb-16 sm:px-6 lg:gap-5">
        <section
          className={`${column} transition-[padding] duration-500 ${
            showIntro ? "pt-[12vh] sm:pt-[16vh] lg:pt-[20vh]" : "pt-2 sm:pt-6 lg:pt-8"
          }`}
        >
          {showIntro && (
            <div className="mb-8 space-y-3 lg:mb-10 lg:text-center">
              <h1 className="text-[42px] leading-[1.02] font-semibold tracking-[-0.04em] sm:text-6xl lg:text-7xl">
                Save any video.
              </h1>
              <p className="text-[15px] text-balance text-muted-foreground sm:text-base lg:text-lg">
                Paste a link. Get the video or audio in full quality.
              </p>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void inspectUrl();
            }}
            className="group relative flex items-center rounded-2xl border bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-colors focus-within:border-foreground/30"
          >
            <label htmlFor="url-input" className="sr-only">
              Video link
            </label>
            <input
              id="url-input"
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
              placeholder="Paste a link"
              className="h-14 min-w-0 flex-1 bg-transparent pr-2 pl-4 text-base outline-none placeholder:text-muted-foreground/70 sm:pl-5"
            />

            <div className="flex shrink-0 items-center gap-1 pr-2">
              {url ? (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Clear"
                  onClick={() => {
                    setUrl("");
                    setInspectError(null);
                    urlInputRef.current?.focus();
                  }}
                  className="text-muted-foreground"
                >
                  <X className="size-4" />
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void handlePasteClipboard()}
                  className="text-muted-foreground"
                >
                  Paste
                </Button>
              )}
              <Button
                type="submit"
                size="icon-lg"
                aria-label="Get video"
                disabled={isInspecting || !url.trim()}
                className="size-10 rounded-xl"
              >
                {isInspecting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <ArrowRight className="size-4" />
                )}
              </Button>
            </div>
          </form>

          {showIntro && (
            <PlatformIcons className="mt-6 px-1 lg:mt-8 lg:justify-center" />
          )}
        </section>

        {showAdvanced && (
          <CookiesPanel
            className={column}
            cookiesText={cookiesText}
            onChange={setCookiesText}
            remember={rememberCookies}
            onRememberChange={setRememberCookies}
            serverCookies={Boolean(health?.serverCookies)}
            onClose={() => setShowAdvanced(false)}
          />
        )}

        {inspectError && (
          <div
            role="alert"
            className={`${column} animate-in fade-in rounded-2xl border border-destructive/25 bg-destructive/5 p-4 duration-200`}
          >
            <p className="text-sm text-foreground">{inspectError}</p>
            <div className="mt-3 flex gap-4 text-[13px] font-medium">
              {lastInspectedUrl && (
                <button
                  type="button"
                  disabled={isInspecting}
                  onClick={() => void inspectUrl(lastInspectedUrl)}
                  className="hover:underline disabled:opacity-50"
                >
                  Try again
                </button>
              )}
              {isCookieError && !showAdvanced && (
                <button
                  type="button"
                  onClick={() => setShowAdvanced(true)}
                  className="hover:underline"
                >
                  Add cookies
                </button>
              )}
            </div>
          </div>
        )}

        {isInspecting && (
          <div
            aria-busy="true"
            aria-label="Loading video"
            className="-mx-4 border-y bg-card sm:mx-0 sm:rounded-2xl sm:border lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
          >
            <div className="flex gap-4 p-4 sm:p-5 lg:flex-col lg:border-r lg:p-6">
              <Skeleton className="aspect-video w-32 shrink-0 rounded-lg sm:w-44 lg:w-full lg:rounded-xl" />
              <div className="flex-1 space-y-2.5 py-1">
                <Skeleton className="h-4 w-11/12 lg:h-5" />
                <Skeleton className="h-4 w-2/3 lg:h-5" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
            <div className="hidden space-y-3 p-6 lg:block">
              <Skeleton className="h-9 w-40 rounded-lg" />
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full rounded-xl" />
              ))}
            </div>
          </div>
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
      </main>

      <footer className="mx-auto flex w-full max-w-5xl flex-col gap-1 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <span>
          by{" "}
          <a
            href="https://github.com/mengleangyoeun"
            target="_blank"
            rel="noreferrer"
            className="text-foreground hover:underline"
          >
            mengleangyoeun
          </a>
        </span>
        <span>Download only what you have rights to.</span>
      </footer>
    </div>
  );
}
