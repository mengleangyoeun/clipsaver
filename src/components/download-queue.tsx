"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileVideo,
  Loader2,
  RotateCw,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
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

function IndeterminateBar() {
  return (
    <div className="relative h-1 w-full overflow-hidden rounded-full bg-muted">
      <div className="animate-indeterminate absolute inset-y-0 w-2/5 rounded-full bg-primary" />
    </div>
  );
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

  if (jobs.length === 0) {
    return null;
  }

  return (
    <Card className="border-border/70 bg-card/60 backdrop-blur-sm">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-2.5">
          <CardTitle className="text-base font-semibold">Downloads</CardTitle>
          {activeCount > 0 ? (
            <Badge className="gap-1 border-primary/25 bg-primary/15 text-primary">
              <Loader2 className="size-3 animate-spin" />
              {activeCount} active
            </Badge>
          ) : (
            <Badge variant="secondary" className="font-mono text-xs">
              {jobs.length}
            </Badge>
          )}
        </div>
        {finishedCount > 0 && (
          <Button
            size="xs"
            variant="ghost"
            onClick={onClearFinished}
            className="text-muted-foreground"
          >
            Clear finished
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-2.5" aria-live="polite">
        {jobs.map((job) => {
          const active = isActive(job);
          const waitingOnServer =
            active && (job.status === "starting" || job.status === "queued");

          return (
            <div
              key={job.id}
              className="flex gap-3 rounded-xl border border-border/60 bg-background/50 p-3"
            >
              <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-muted sm:h-14 sm:w-24">
                {job.thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={job.thumbnail}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                    <FileVideo className="size-5 opacity-50" />
                  </div>
                )}
                {job.status === "completed" && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                    <CheckCircle2 className="size-5 text-emerald-400" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="line-clamp-1 text-sm font-medium">
                      {job.title}
                    </p>
                    <p className="font-mono text-[10px] uppercase text-muted-foreground">
                      {job.qualityLabel} · {job.container}
                    </p>
                  </div>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={active ? "Cancel download" : "Remove from list"}
                    onClick={() => onRemoveJob(job.id)}
                    className="-mt-1 -mr-1 text-muted-foreground hover:text-destructive"
                  >
                    {active ? <X className="size-4" /> : <Trash2 className="size-4" />}
                  </Button>
                </div>

                {active && (
                  <div className="space-y-1.5">
                    {waitingOnServer ? (
                      <IndeterminateBar />
                    ) : (
                      <Progress value={job.percent} className="w-full" />
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-x-2 text-[11px] text-muted-foreground">
                      <span>
                        {job.stage}
                        {waitingOnServer &&
                          now > job.createdAt &&
                          ` · ${formatElapsed(now - job.createdAt)}`}
                      </span>
                      {!waitingOnServer && (
                        <span className="font-mono">
                          {Math.round(job.percent)}%
                          {job.downloadedBytes
                            ? ` · ${formatBytes(job.downloadedBytes)}`
                            : ""}
                          {job.speed ? ` · ${job.speed}` : ""}
                          {job.eta ? ` · ${job.eta} left` : ""}
                        </span>
                      )}
                    </div>
                    {waitingOnServer && now - job.createdAt > 8000 && (
                      <p className="text-[11px] text-muted-foreground/80">
                        The server downloads and merges the file first — longer
                        or higher-quality videos take a bit.
                      </p>
                    )}
                  </div>
                )}

                {job.status === "completed" && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs text-emerald-600 dark:text-emerald-400">
                      Done
                      {job.fileSize != null && ` · ${formatBytes(job.fileSize)}`}
                    </span>
                    <Button
                      size="sm"
                      onClick={() => onSaveFile(job.id, job.filename)}
                      className="gap-1.5"
                    >
                      <Download className="size-3.5" />
                      Save again
                    </Button>
                  </div>
                )}

                {job.status === "failed" && (
                  <div className="space-y-2">
                    <div className="flex items-start gap-1.5 text-xs text-destructive">
                      <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                      <span>{job.error ?? "Download failed."}</span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onRetryJob(job.id)}
                      className="gap-1.5"
                    >
                      <RotateCw className="size-3.5" />
                      Retry
                    </Button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
