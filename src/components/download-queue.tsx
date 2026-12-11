"use client";

import { useEffect, useState } from "react";
import { ArrowDown, Film, RotateCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/formatters";
import type { DownloadJob } from "@/lib/types";

interface DownloadQueueProps {
  jobs: DownloadJob[];
  onSaveFile: (jobId: string, filename?: string | null) => void;
  onRemoveJob: (jobId: string) => void;
  onRetryJob: (jobId: string) => void;
  onClearFinished: () => void;
}

function isActive(job: DownloadJob) {
  return (
    job.status === "queued" ||
    job.status === "starting" ||
    job.status === "downloading" ||
    job.status === "merging"
  );
}

function formatElapsed(ms: number) {
  const secs = Math.max(0, Math.floor(ms / 1000));
  return secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${secs % 60}s`;
}

/** Ticks once a second while `enabled`, for elapsed-time labels. */
function useNow(enabled: boolean) {
  // Starts at 0 (not Date.now()) so prerendering stays deterministic.
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [enabled]);
  return now;
}

function statusLine(job: DownloadJob, now: number): string {
  if (job.status === "queued" || job.status === "starting") {
    const elapsed = now > job.createdAt ? ` · ${formatElapsed(now - job.createdAt)}` : "";
    return `Preparing${elapsed}`;
  }
  if (job.status === "merging") return "Finishing up";
  if (job.status === "downloading") {
    return [
      `${Math.round(job.percent)}%`,
      job.downloadedBytes ? formatBytes(job.downloadedBytes) : null,
      job.speed,
      job.eta ? `${job.eta} left` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (job.status === "completed") {
    return ["Saved", job.fileSize != null ? formatBytes(job.fileSize) : null]
      .filter(Boolean)
      .join(" · ");
  }
  if (job.status === "cancelled") return "Cancelled";
  return job.error ?? "Download failed";
}

export function DownloadQueue({
  jobs,
  onSaveFile,
  onRemoveJob,
  onRetryJob,
  onClearFinished,
}: DownloadQueueProps) {
  const activeCount = jobs.filter(isActive).length;
  const finishedCount = jobs.length - activeCount;
  const now = useNow(activeCount > 0);

  if (jobs.length === 0) return null;

  return (
    <section aria-label="Downloads" className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-[13px] font-medium text-muted-foreground">
          Downloads
        </h2>
        {finishedCount > 0 && (
          <button
            type="button"
            onClick={onClearFinished}
            className="text-[13px] text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>

      <ul
        aria-live="polite"
        className="-mx-4 divide-y overflow-hidden border-y bg-card sm:mx-0 sm:rounded-2xl sm:border"
      >
        {jobs.map((job) => {
          const active = isActive(job);
          const preparing = job.status === "queued" || job.status === "starting";
          const failed = job.status === "failed";

          return (
            <li key={job.id} className="relative flex items-center gap-3 px-4 py-3 sm:px-3">
              <div className="relative aspect-video w-20 shrink-0 sm:w-16 lg:w-24 overflow-hidden rounded-md bg-muted">
                {job.thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={job.thumbnail}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="size-full object-cover"
                  />
                ) : (
                  <Film className="absolute inset-0 m-auto size-4 text-muted-foreground/50" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{job.title}</p>
                <p
                  className={`truncate text-[13px] tabular-nums ${
                    failed ? "text-destructive" : "text-muted-foreground"
                  }`}
                  title={failed ? (job.error ?? undefined) : undefined}
                >
                  {statusLine(job, now)}
                </p>
              </div>

              <div className="flex shrink-0 items-center">
                {job.status === "completed" && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Save again"
                    onClick={() => onSaveFile(job.id, job.filename)}
                  >
                    <ArrowDown className="size-4" />
                  </Button>
                )}
                {failed && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Retry"
                    onClick={() => onRetryJob(job.id)}
                  >
                    <RotateCw className="size-4" />
                  </Button>
                )}
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={active ? "Cancel" : "Remove"}
                  onClick={() => onRemoveJob(job.id)}
                  className="text-muted-foreground"
                >
                  <X className="size-4" />
                </Button>
              </div>

              {active && (
                <div className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-muted">
                  {preparing ? (
                    <div className="animate-indeterminate h-full w-1/3 bg-foreground" />
                  ) : (
                    <div
                      className="h-full bg-foreground transition-[width] duration-300"
                      style={{ width: `${Math.max(2, job.percent)}%` }}
                    />
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
