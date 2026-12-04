"use client";

import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileVideo,
  Loader2,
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
}

export function DownloadQueue({
  jobs,
  onSaveFile,
  onRemoveJob,
}: DownloadQueueProps) {
  if (jobs.length === 0) {
    return null;
  }

  const activeCount = jobs.filter(
    (j) =>
      j.status === "queued" ||
      j.status === "starting" ||
      j.status === "downloading" ||
      j.status === "merging"
  ).length;

  return (
    <Card className="border-border/70 bg-card/60 backdrop-blur-sm">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-2.5">
          <CardTitle className="text-base font-semibold">
            Downloads
          </CardTitle>
          <Badge variant="secondary" className="font-mono text-xs">
            {jobs.length}
          </Badge>
          {activeCount > 0 && (
            <Badge className="gap-1 bg-primary/15 text-primary border-primary/25">
              <Loader2 className="size-3 animate-spin" />
              {activeCount} active
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {jobs.map((job) => {
          const isActive =
            job.status === "queued" ||
            job.status === "starting" ||
            job.status === "downloading" ||
            job.status === "merging";

          return (
            <div
              key={job.id}
              className="flex flex-col gap-3 rounded-xl border border-border/60 bg-background/50 p-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div className="relative hidden h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-muted sm:block">
                  {job.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={job.thumbnail}
                      alt={job.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                      <FileVideo className="size-5 opacity-50" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium">{job.title}</p>
                    <Badge
                      variant="outline"
                      className="font-mono text-[10px] uppercase"
                    >
                      {job.qualityLabel} • {job.container}
                    </Badge>
                  </div>

                  {isActive && (
                    <div className="space-y-1.5">
                      <Progress value={job.percent} className="w-full" />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <Loader2 className="size-3 animate-spin text-primary" />
                          {job.stage}
                        </span>
                        <span className="font-mono">
                          {job.percent.toFixed(1)}%
                          {job.speed ? ` • ${job.speed}` : ""}
                          {job.eta ? ` • ETA ${job.eta}` : ""}
                        </span>
                      </div>
                    </div>
                  )}

                  {job.status === "completed" && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-400">
                      <CheckCircle2 className="size-3.5 shrink-0" />
                      <span className="truncate font-medium">
                        {job.filename ?? "Ready to save"}
                      </span>
                      {job.fileSize != null && (
                        <span className="font-mono text-muted-foreground">
                          ({formatBytes(job.fileSize)})
                        </span>
                      )}
                    </div>
                  )}

                  {job.status === "failed" && (
                    <div className="flex items-start gap-1.5 text-xs text-destructive">
                      <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                      <span>{job.error ?? "Download failed."}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2">
                {job.status === "completed" && (
                  <Button
                    size="sm"
                    onClick={() => onSaveFile(job.id, job.filename)}
                    className="gap-1.5"
                  >
                    <Download className="size-3.5" />
                    Save File
                  </Button>
                )}

                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={isActive ? "Cancel download" : "Remove from list"}
                  onClick={() => onRemoveJob(job.id)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  {isActive ? (
                    <X className="size-4" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                </Button>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
